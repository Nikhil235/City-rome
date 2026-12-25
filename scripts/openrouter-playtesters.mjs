import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync, appendFileSync } from 'node:fs';
import path from 'node:path';
import { waitForGameReady, withGameBrowser } from './browser-helper.mjs';
import { openRouterChat } from './openrouter-client.mjs';

const ROOT = path.resolve('.');
const PROGRESS_FILE = path.join(ROOT, 'PROGRESS.md');
const REFERENCE_IMG = path.join(ROOT, 'reference', 'reference.jpg');
const AGENT_SHOTS_DIR = path.join(ROOT, 'shots', 'agents');
const REPORTS_DIR = path.join(ROOT, 'reports', 'agents');
const SUMMARY_FILE = path.join(ROOT, 'reports', 'playtest-summary.md');

const DEFAULT_VISION_MODEL = 'google/gemini-2.5-pro';
const DEFAULT_CODE_MODEL = 'anthropic/claude-sonnet-4';

const AGENT_PROFILES = {
  scout: {
    id: 'scout',
    name: 'Scout',
    role: 'Movement & Physics',
    files: [
      'src/player/PlayerController.ts',
      'src/player/Collision.ts',
      'src/world/villageLayout.ts',
      'src/entities/AgentAvatarManager.ts',
    ],
  },
  lumen: {
    id: 'lumen',
    name: 'Lumen',
    role: 'Lighting & Visuals',
    files: [
      'src/atmosphere/DayNightCycle.ts',
      'src/atmosphere/Effects.ts',
      'src/atmosphere/PostProcessing.ts',
      'src/world/textureAtlas.ts',
      'src/world/PropsManager.ts',
    ],
  },
  keeper: {
    id: 'keeper',
    name: 'Keeper',
    role: 'World & UI',
    files: [
      'src/main.ts',
      'src/world/terrainGen.ts',
      'src/world/PropsManager.ts',
      'src/entities/Interactables.ts',
      'src/ui/PauseOverlay.ts',
      'src/ui/SettingsMenu.ts',
    ],
  },
};

function loadDotEnv() {
  const envPath = path.join(ROOT, '.env');
  if (!existsSync(envPath)) return;
  const content = readFileSync(envPath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (!(key in process.env)) {
      process.env[key] = val;
    }
  }
}

function parseArgs(argv) {
  const opts = {
    agent: 'all',
    analyzeOnly: false,
    simulateOnly: false,
    maxFixes: 2,
    model: null,
    visionModel: null,
    codeModel: null,
    help: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--help' || a === '-h') opts.help = true;
    else if (a === '--analyze-only') opts.analyzeOnly = true;
    else if (a === '--simulate-only') opts.simulateOnly = true;
    else if (a === '--agent' && argv[i + 1]) opts.agent = argv[++i].toLowerCase();
    else if (a.startsWith('--agent=')) opts.agent = a.split('=')[1].toLowerCase();
    else if (a === '--max-fixes' && argv[i + 1]) opts.maxFixes = Number(argv[++i]);
    else if (a.startsWith('--max-fixes=')) opts.maxFixes = Number(a.split('=')[1]);
    else if (a === '--model' && argv[i + 1]) opts.model = argv[++i];
    else if (a.startsWith('--model=')) opts.model = a.split('=')[1];
    else if (a === '--vision-model' && argv[i + 1]) opts.visionModel = argv[++i];
    else if (a.startsWith('--vision-model=')) opts.visionModel = a.split('=')[1];
    else if (a === '--code-model' && argv[i + 1]) opts.codeModel = argv[++i];
    else if (a.startsWith('--code-model=')) opts.codeModel = a.split('=')[1];
  }
  return opts;
}

function parseModelList(raw) {
  if (!raw) return [];
  return raw.split(',').map((s) => s.trim()).filter(Boolean);
}

function buildFallbackChain(primary, fallbacks) {
  const seen = new Set();
  const out = [];
  for (const id of [primary, ...fallbacks]) {
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}

function resolveModels(opts) {
  const shared = opts.model || process.env.OPENROUTER_MODEL || null;
  const visionPrimary =
    opts.visionModel || opts.model || process.env.OPENROUTER_VISION_MODEL || shared || DEFAULT_VISION_MODEL;
  const visionFallbacks =
    opts.visionModel || opts.model ? [] : parseModelList(process.env.OPENROUTER_VISION_FALLBACKS);

  const codePrimary =
    opts.codeModel || opts.model || process.env.OPENROUTER_CODE_MODEL || shared || DEFAULT_CODE_MODEL;
  const codeFallbacks =
    opts.codeModel || opts.model ? [] : parseModelList(process.env.OPENROUTER_CODE_FALLBACKS);

  return {
    visionPrimary,
    visionChain: buildFallbackChain(visionPrimary, visionFallbacks),
    codePrimary,
    codeChain: buildFallbackChain(codePrimary, codeFallbacks),
  };
}

function printHelp() {
  console.log(`
OpenRouter In-City AI Playtester Characters

Places 3 AI agent characters inside Voxel Forest Village (Scout, Lumen, Keeper),
has each explore the city as a player to analyze what's ON and what's OFF,
saves POV screenshots + ON/OFF reports, and applies fixes via the coding model.

Usage:
  npm run agents:playtest -- [options]
  npm run agents:analyze -- [options]
  npm run agents:sim

Options:
  --agent <scout|lumen|keeper|all>   Which agent character(s) run (default: all)
  --analyze-only                     Run playtest + OpenRouter ON/OFF report without editing code
  --simulate-only                    Run playtest & save POV shots/telemetry without calling OpenRouter
  --max-fixes <N>                    Max fix iterations per agent (default: 2)
  --vision-model <id>                Override Stage 1 vision model
  --code-model <id>                  Override Stage 2 coding model
  --model <id>                       Override both roles
  --help, -h                         Show this help message
`);
}

function isEditablePath(relPath) {
  const normalized = relPath.replace(/\\/g, '/').replace(/^\.\//, '');
  if (normalized.includes('..') || path.isAbsolute(relPath)) return false;
  return normalized === 'index.html' || normalized.startsWith('src/');
}

function readFilesBlock(relPaths) {
  const parts = [];
  for (const rel of relPaths) {
    const clean = rel.replace(/\\/g, '/').replace(/^\.\//, '');
    if (!isEditablePath(clean)) continue;
    const full = path.join(ROOT, clean);
    if (!existsSync(full)) continue;
    parts.push(`--- FILE: ${clean} ---\n${readFileSync(full, 'utf8')}`);
  }
  return parts.join('\n\n');
}

function imageToDataUrl(filePath, mimeType) {
  if (!existsSync(filePath)) return null;
  return `data:${mimeType};base64,${readFileSync(filePath).toString('base64')}`;
}

function runShell(cmd) {
  const res = spawnSync(cmd, {
    cwd: ROOT,
    shell: true,
    encoding: 'utf8',
    timeout: 180000,
    maxBuffer: 10 * 1024 * 1024,
  });
  return {
    status: res.status ?? 1,
    stdout: (res.stdout || '').trim(),
    stderr: (res.stderr || '').trim(),
  };
}

async function runScoutPlaytest(page) {
  const telemetry = { agent: 'scout', role: 'Movement & Physics', checks: {}, shots: [] };

  // 1. Free roam along clear main road (southward)
  await page.evaluate(() => {
    window.__GAME__.setTimeOfDay(0.33);
    window.__GAME__.placeAgent('scout', 0.5, 15.1, 10.5, Math.PI, -0.08, 'Testing free movement');
    window.__GAME__.followAgent('scout', 'third-person');
  });
  await page.waitForTimeout(350);
  telemetry.checks.freeRoam = await page.evaluate(() =>
    window.__GAME__.stepAgent('scout', { forward: 1, sprint: false, steps: 120, dt: 1 / 60 }),
  );
  const plazaShot = path.join(AGENT_SHOTS_DIR, 'scout-plaza.jpg');
  await page.waitForTimeout(250);
  await page.screenshot({ path: plazaShot, type: 'jpeg', quality: 80 });
  telemetry.shots.push(plazaShot);

  // 2. Wall collision against house_west east wall
  await page.evaluate(() => {
    window.__GAME__.placeAgent('scout', -10.3, 15.1, 0.2, Math.PI / 2, -0.04, 'Testing wall collision');
  });
  telemetry.checks.wallCollision = await page.evaluate(() =>
    window.__GAME__.stepAgent('scout', { forward: 1, steps: 90, dt: 1 / 60 }),
  );

  // 3. 1-block step-up onto central bell stone pedestal (pedestal top is y=16 at x=-1..1, z=1..3)
  await page.evaluate(() => {
    window.__GAME__.placeAgent('scout', 0.5, 15.1, 4.4, 0, -0.1, 'Testing 1-block step-up');
  });
  telemetry.checks.stepUp = await page.evaluate(() =>
    window.__GAME__.stepAgent('scout', { forward: 1, steps: 75, dt: 1 / 60 }),
  );

  // 4. Jump into winding stream to verify swimming/water detection
  await page.evaluate(() => {
    window.__GAME__.placeAgent('scout', 13.5, 13.2, -3.5, 0.1, -0.05, 'Testing stream swim');
    window.__GAME__.followAgent('scout', 'third-person');
  });
  telemetry.checks.streamSwim = await page.evaluate(() =>
    window.__GAME__.stepAgent('scout', { forward: 0.4, steps: 45, dt: 1 / 60 }),
  );
  await page.waitForTimeout(300);
  const streamShot = path.join(AGENT_SHOTS_DIR, 'scout-stream.jpg');
  await page.screenshot({ path: streamShot, type: 'jpeg', quality: 80 });
  telemetry.shots.push(streamShot);

  await page.evaluate(() => {
    window.__GAME__.setAgentStatus('scout', 'Done scouting');
    window.__GAME__.followAgent(null);
  });

  return telemetry;
}

async function runLumenPlaytest(page) {
  const telemetry = { agent: 'lumen', role: 'Lighting & Visuals', checks: {}, shots: [] };

  // 1. Golden hour view from plaza looking north toward bell, conifers & waterfall
  await page.evaluate(() => {
    window.__GAME__.setTimeOfDay(0.33);
    window.__GAME__.placeAgent('lumen', 0.5, 15.1, 9.2, 0, 0.04, 'Inspecting golden sun');
    window.__GAME__.followAgent('lumen', 'first-person');
  });
  await page.waitForTimeout(550);
  const dayShot = path.join(AGENT_SHOTS_DIR, 'lumen-day.jpg');
  await page.screenshot({ path: dayShot, type: 'jpeg', quality: 80 });
  telemetry.shots.push(dayShot);
  telemetry.checks.dayStats = await page.evaluate(() => window.__GAME__.getRenderStats());

  // 2. Houses & bridge view
  await page.evaluate(() => {
    window.__GAME__.placeAgent('lumen', 14.5, 15.1, 2.0, 0.35, 0.02, 'Inspecting bridge & cliff');
    window.__GAME__.followAgent('lumen', 'first-person');
  });
  await page.waitForTimeout(450);
  const housesShot = path.join(AGENT_SHOTS_DIR, 'lumen-houses.jpg');
  await page.screenshot({ path: housesShot, type: 'jpeg', quality: 80 });
  telemetry.shots.push(housesShot);

  // 3. Nighttime lantern lighting & starry sky check
  await page.evaluate(() => {
    window.__GAME__.setTimeOfDay(0.02);
    window.__GAME__.placeAgent('lumen', 1.5, 15.1, 9.5, 0.08, 0.04, 'Inspecting night lanterns');
    window.__GAME__.followAgent('lumen', 'first-person');
  });
  await page.waitForTimeout(550);
  const nightShot = path.join(AGENT_SHOTS_DIR, 'lumen-night.jpg');
  await page.screenshot({ path: nightShot, type: 'jpeg', quality: 80 });
  telemetry.shots.push(nightShot);
  telemetry.checks.nightStats = await page.evaluate(() => window.__GAME__.getRenderStats());

  // Restore daytime
  await page.evaluate(() => {
    window.__GAME__.setTimeOfDay(0.33);
    window.__GAME__.setAgentStatus('lumen', 'Done lighting check');
    window.__GAME__.followAgent(null);
  });

  return telemetry;
}

async function runKeeperPlaytest(page) {
  const telemetry = { agent: 'keeper', role: 'World & UI', checks: {}, shots: [] };
  const consoleErrors = [];
  const consoleWarnings = [];

  const onConsole = (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
    else if (msg.type() === 'warning') consoleWarnings.push(msg.text());
  };
  const onPageError = (err) => consoleErrors.push(err.message);
  page.on('console', onConsole);
  page.on('pageerror', onPageError);

  try {
    // 1. Ring the central plaza bell
    await page.evaluate(() => {
      window.__GAME__.setTimeOfDay(0.33);
      window.__GAME__.placeAgent('keeper', 0.5, 15.1, 4.8, 0, 0.14, 'Ringing plaza bell');
      window.__GAME__.followAgent('keeper', 'third-person');
    });
    await page.waitForTimeout(250);
    telemetry.checks.bellInteract = await page.evaluate(() =>
      window.__GAME__.stepAgent('keeper', { interact: true, steps: 2, dt: 1 / 60 }),
    );
    await page.waitForTimeout(300);
    const bellShot = path.join(AGENT_SHOTS_DIR, 'keeper-bell.jpg');
    await page.screenshot({ path: bellShot, type: 'jpeg', quality: 80 });
    telemetry.shots.push(bellShot);

    // 2. Open house_west door & walk inside its 2-story interior (no loading screen)
    await page.evaluate(() => {
      window.__GAME__.placeAgent('keeper', -10.2, 15.1, 1.5, Math.PI / 2, -0.02, 'Entering house_west');
      window.__GAME__.followAgent('keeper', 'first-person');
    });
    await page.waitForTimeout(200);
    telemetry.checks.doorOpen = await page.evaluate(() =>
      window.__GAME__.stepAgent('keeper', { interact: true, steps: 2, dt: 1 / 60 }),
    );
    telemetry.checks.enterHouse = await page.evaluate(() =>
      window.__GAME__.stepAgent('keeper', { forward: 1, steps: 55, dt: 1 / 60 }),
    );
    await page.waitForTimeout(350);
    const interiorShot = path.join(AGENT_SHOTS_DIR, 'keeper-interior.jpg');
    await page.screenshot({ path: interiorShot, type: 'jpeg', quality: 80 });
    telemetry.shots.push(interiorShot);

    // 3. Test Pause overlay & Settings modal
    await page.evaluate(() => {
      window.__GAME__.followAgent(null);
      window.__GAME__.setAgentStatus('keeper', 'Testing pause & UI');
    });
    await page.mouse.click(640, 360);
    await page.waitForTimeout(200);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(250);
    const pauseVisible = await page.locator('.pause-overlay').isVisible();
    telemetry.checks.pauseOverlay = { visibleAfterEsc: pauseVisible };
    if (pauseVisible) {
      await page.locator('.pause-overlay').click();
      await page.waitForTimeout(200);
    }

    await page.keyboard.press('Tab');
    await page.waitForTimeout(200);
    const settingsVisible = await page.locator('.settings-overlay').isVisible();
    telemetry.checks.settingsModal = { visibleAfterTab: settingsVisible };
    if (settingsVisible) {
      await page.keyboard.press('Escape');
      await page.waitForTimeout(150);
    }

    telemetry.checks.consoleErrors = consoleErrors;
    telemetry.checks.consoleWarnings = consoleWarnings;
    await page.evaluate(() => {
      window.__GAME__.setAgentStatus('keeper', 'Done world & UI check');
    });
  } finally {
    page.off('console', onConsole);
    page.off('pageerror', onPageError);
  }

  return telemetry;
}

async function runAgentPlaytests(selectedIds) {
  mkdirSync(AGENT_SHOTS_DIR, { recursive: true });
  mkdirSync(REPORTS_DIR, { recursive: true });

  const session = await withGameBrowser({ port: 4188, width: 1280, height: 720 });
  const { page, url } = session;
  const results = {};

  try {
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await waitForGameReady(page);
    await page.waitForTimeout(700);

    for (const id of selectedIds) {
      console.log(`[playtest] Running in-city character: ${AGENT_PROFILES[id].name} (${id})`);
      if (id === 'scout') results[id] = await runScoutPlaytest(page);
      else if (id === 'lumen') results[id] = await runLumenPlaytest(page);
      else if (id === 'keeper') results[id] = await runKeeperPlaytest(page);
    }
  } finally {
    await session.close();
  }

  return results;
}

async function analyzeWithVision({ apiKey, models, siteUrl, appName, profile, telemetry }) {
  const systemPrompt = [
    `You are "${profile.name}", an autonomous AI playtester character (${profile.role}) roaming inside Voxel Forest Village.`,
    'You just played through the village as a character. Inspect your own POV screenshots (vs reference/reference.jpg when applicable) and your telemetry JSON.',
    'Report clearly what is ON (working / matching the art style) and what is OFF (broken, buggy, ugly, dark, blocked, or missing).',
    'Respond strictly as a single valid JSON object:',
    '{',
    `  "agent": "${profile.id}",`,
    '  "verdict": "PASS or ISSUES_FOUND",',
    '  "whats_on": ["concrete working feature 1", "..."],',
    '  "whats_off": [{ "issue": "...", "severity": "high|medium|low", "evidence": "...", "file_hint": "src/..." }],',
    '  "fix_brief": "clear minimal instructions for Stage 2 coding model to fix the highest-impact OFF items"',
    '}',
  ].join('\n');

  const userContent = [
    {
      type: 'text',
      text: `Telemetry from ${profile.name} (${profile.role}):\n${JSON.stringify(telemetry.checks, null, 2)}`,
    },
  ];

  const refUrl = imageToDataUrl(REFERENCE_IMG, 'image/jpeg');
  if (refUrl && profile.id === 'lumen') {
    userContent.push({ type: 'text', text: 'Reference art style target:' });
    userContent.push({ type: 'image_url', image_url: { url: refUrl } });
  }

  for (const shotPath of telemetry.shots) {
    const mime = shotPath.endsWith('.jpg') ? 'image/jpeg' : 'image/png';
    const shotUrl = imageToDataUrl(shotPath, mime);
    if (shotUrl) {
      userContent.push({ type: 'text', text: `Character POV screenshot: ${path.basename(shotPath)}` });
      userContent.push({ type: 'image_url', image_url: { url: shotUrl } });
    }
  }

  return openRouterChat({
    apiKey,
    modelChain: models.visionChain,
    siteUrl,
    appName,
    temperature: 0.2,
    requireVision: true,
    allowTextFallback: profile.id !== 'lumen',
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userContent },
    ],
  });
}

async function fixWithCodeModel({ apiKey, models, siteUrl, appName, profile, report }) {
  const fileSet = new Set(profile.files);
  for (const off of report.whats_off || []) {
    if (off?.file_hint && isEditablePath(off.file_hint)) fileSet.add(off.file_hint);
  }
  const filesBlock = readFilesBlock(Array.from(fileSet));

  const systemPrompt = [
    `You are Stage 2 (Coding Fixer) fixing the OFF items reported by AI playtester "${profile.name}" (${profile.role}).`,
    'STRICT RULES:',
    '- Only edit files inside src/ or index.html (NEVER touch goal.md, tests/, scripts/, package.json, or .env).',
    '- Make minimal, high-impact search/replace edits with exact verbatim `search` substrings.',
    '- Respond strictly as a single valid JSON object:',
    '{',
    '  "summary": "brief summary of fixes applied",',
    '  "edits": [{ "file": "src/...", "search": "exact text", "replace": "replacement text" }]',
    '}',
  ].join('\n');

  const userPrompt = [
    `Agent: ${profile.name} (${profile.role})`,
    `OFF items:\n${JSON.stringify(report.whats_off || [], null, 2)}`,
    `Fix brief:\n${report.fix_brief || ''}`,
    `--- SOURCE FILES ---\n${filesBlock}`,
  ].join('\n\n');

  return openRouterChat({
    apiKey,
    modelChain: models.codeChain,
    siteUrl,
    appName,
    temperature: 0.15,
    requireVision: false,
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt },
    ],
  });
}

function logProgress(entry) {
  if (!existsSync(PROGRESS_FILE)) return;
  appendFileSync(PROGRESS_FILE, `\n- \`${new Date().toISOString()}\` — ${entry}\n`, 'utf8');
}

function applyEdits(edits) {
  const backups = new Map();
  const applied = [];
  const skipped = [];
  for (const edit of edits || []) {
    if (!edit || typeof edit.file !== 'string' || typeof edit.search !== 'string' || typeof edit.replace !== 'string') {
      skipped.push('Malformed edit');
      continue;
    }
    const rel = edit.file.replace(/\\/g, '/').replace(/^\.\//, '');
    if (!isEditablePath(rel)) {
      skipped.push(`Blocked path: ${rel}`);
      continue;
    }
    const full = path.join(ROOT, rel);
    if (!existsSync(full)) {
      skipped.push(`Missing file: ${rel}`);
      continue;
    }
    const current = readFileSync(full, 'utf8');
    if (!current.includes(edit.search)) {
      skipped.push(`Search not found in ${rel}`);
      continue;
    }
    if (!backups.has(full)) backups.set(full, current);
    writeFileSync(full, current.replace(edit.search, edit.replace), 'utf8');
    applied.push(rel);
  }
  return { backups, applied, skipped };
}

function rollback(backups) {
  for (const [full, original] of backups.entries()) {
    writeFileSync(full, original, 'utf8');
  }
}

function writeSummaryMarkdown(reports) {
  const lines = ['# AI Agent Playtest Summary', '', `Updated: ${new Date().toISOString()}`, ''];
  for (const [id, data] of Object.entries(reports)) {
    const profile = AGENT_PROFILES[id];
    lines.push(`## [AI] ${profile.name} — ${profile.role}`);
    if (data.verdict) lines.push(`- **Verdict:** ${data.verdict}`);
    lines.push('- **ON (working):**');
    if (Array.isArray(data.whats_on) && data.whats_on.length > 0) {
      for (const on of data.whats_on) lines.push(`  - [ON] ${on}`);
    } else {
      lines.push('  - (telemetry only — see JSON report)');
    }
    lines.push('- **OFF (issues):**');
    if (Array.isArray(data.whats_off) && data.whats_off.length > 0) {
      for (const off of data.whats_off) {
        lines.push(`  - [OFF:${off.severity || 'info'}] ${off.issue} (${off.file_hint || 'general'}) — ${off.evidence || ''}`);
      }
    } else {
      lines.push('  - (none reported)');
    }
    lines.push('');
  }
  writeFileSync(SUMMARY_FILE, lines.join('\n'), 'utf8');
}

async function main() {
  loadDotEnv();
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    printHelp();
    return;
  }

  const selectedIds = opts.agent === 'all' ? Object.keys(AGENT_PROFILES) : [opts.agent];
  for (const id of selectedIds) {
    if (!AGENT_PROFILES[id]) {
      console.error(`Unknown agent "${id}". Use: scout | lumen | keeper | all`);
      process.exit(1);
    }
  }

  if (!opts.simulateOnly) {
    const apiKey = process.env.OPENROUTER_API_KEY;
    if (!apiKey || apiKey === 'your-openrouter-api-key-here') {
      console.error('Missing OPENROUTER_API_KEY in .env. Use --simulate-only to run local playtests without OpenRouter.');
      process.exit(1);
    }
  }

  const models = resolveModels(opts);
  const apiKey = process.env.OPENROUTER_API_KEY;
  const siteUrl = process.env.OPENROUTER_SITE_URL || 'http://localhost:5173';
  const appName = process.env.OPENROUTER_APP_NAME || 'Voxel Forest Village Playtesters';

  console.log(`[playtest] Agents: ${selectedIds.join(', ')}`);
  console.log(
    `[playtest] Mode: ${opts.simulateOnly ? 'simulate-only (no OpenRouter)' : opts.analyzeOnly ? 'analyze-only' : 'analyze + fix'}`,
  );

  const telemetries = await runAgentPlaytests(selectedIds);
  const allReports = {};

  for (const id of selectedIds) {
    const profile = AGENT_PROFILES[id];
    const telemetry = telemetries[id];
    const reportPath = path.join(REPORTS_DIR, `${id}.json`);

    if (opts.simulateOnly) {
      console.log(`\n[sim] ${profile.name} (${profile.role}) telemetry:`);
      console.log(JSON.stringify(telemetry.checks, null, 2));
      console.log(`[sim] Shots: ${telemetry.shots.map((p) => path.relative(ROOT, p)).join(', ')}`);
      const simReport = {
        agent: id,
        verdict: 'SIMULATED',
        whats_on: [],
        whats_off: [],
        telemetry: telemetry.checks,
        shots: telemetry.shots.map((p) => path.relative(ROOT, p)),
      };
      writeFileSync(reportPath, JSON.stringify(simReport, null, 2), 'utf8');
      allReports[id] = simReport;
      continue;
    }

    console.log(`\n[playtest] ${profile.name} analyzing POV shots & telemetry (${models.visionChain[0]})...`);
    let visionRes;
    try {
      visionRes = await analyzeWithVision({ apiKey, models, siteUrl, appName, profile, telemetry });
    } catch (err) {
      console.error(`[${profile.name}] Analysis failed: ${err.message}`);
      const errReport = {
        agent: id,
        verdict: 'ERROR',
        whats_on: [],
        whats_off: [{ issue: 'OpenRouter analysis failed', severity: 'high', evidence: err.message.slice(0, 240), file_hint: '.env' }],
        telemetry: telemetry.checks,
        shots: telemetry.shots.map((p) => path.relative(ROOT, p)),
      };
      writeFileSync(reportPath, JSON.stringify(errReport, null, 2), 'utf8');
      allReports[id] = errReport;
      process.exitCode = 1;
      continue;
    }

    const report = visionRes.parsed;
    report.telemetry = telemetry.checks;
    report.visionServedBy = visionRes.servedModel;
    if (visionRes.textFallbackUsed) {
      report.note = 'Analyzed via text-only telemetry fallback because free vision endpoints were unavailable.';
    }
    writeFileSync(reportPath, JSON.stringify(report, null, 2), 'utf8');
    allReports[id] = report;

    console.log(
      `[${profile.name}] Verdict: ${report.verdict} (via ${visionRes.servedModel}${visionRes.textFallbackUsed ? ', text-fallback' : ''})`,
    );
    for (const on of report.whats_on || []) console.log(`  [ON]  ${on}`);
    for (const off of report.whats_off || []) console.log(`  [OFF] (${off.severity}) ${off.issue}`);

    if (!opts.analyzeOnly && Array.isArray(report.whats_off) && report.whats_off.length > 0) {
      for (let fixIter = 1; fixIter <= opts.maxFixes; fixIter++) {
        console.log(`[${profile.name}] Fix attempt ${fixIter}/${opts.maxFixes} (${models.codeChain[0]})...`);
        let codeRes;
        try {
          codeRes = await fixWithCodeModel({ apiKey, models, siteUrl, appName, profile, report });
        } catch (err) {
          console.error(`[${profile.name}] Fix attempt failed: ${err.message}`);
          process.exitCode = 1;
          break;
        }
        const { backups, applied, skipped } = applyEdits(codeRes.parsed.edits);
        console.log(`[${profile.name}] Applied: ${applied.join(', ') || '(none)'} (via ${codeRes.servedModel})`);
        if (skipped.length > 0) console.warn(`[${profile.name}] Skipped: ${skipped.join('; ')}`);
        if (applied.length === 0) break;

        const tsc = runShell('npx tsc --noEmit');
        if (tsc.status !== 0) {
          console.warn(`[${profile.name}] tsc failed — rolling back.`);
          rollback(backups);
          continue;
        }
        logProgress(
          `AI playtester ${profile.name} (vision: \`${visionRes.servedModel}\`, code: \`${codeRes.servedModel}\`) fixed [${applied.join(', ')}]: ${codeRes.parsed.summary}`,
        );
        break;
      }
    }
  }

  writeSummaryMarkdown(allReports);
  console.log(`\n[playtest] Saved summary to ${path.relative(ROOT, SUMMARY_FILE)}`);
}

main().catch((err) => {
  console.error(`[playtest] ERROR: ${err.message}`);
  process.exitCode = 1;
});

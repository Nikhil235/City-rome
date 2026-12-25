import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync, appendFileSync } from 'node:fs';
import path from 'node:path';
import { openRouterChat } from './openrouter-client.mjs';

const ROOT = path.resolve('.');
const GOAL_FILE = path.join(ROOT, 'goal.md');
const PROGRESS_FILE = path.join(ROOT, 'PROGRESS.md');
const REFERENCE_IMG = path.join(ROOT, 'reference', 'reference.jpg');
const SHOTS_DIR = path.join(ROOT, 'shots');

const DEFAULT_VISION_MODEL = 'google/gemini-2.5-pro';
const DEFAULT_CODE_MODEL = 'anthropic/claude-sonnet-4';

const GOAL_CONFIG = {
  G1: {
    name: 'Player movement',
    checkCmd: 'npm run test:e2e -- movement',
    files: [
      'src/player/PlayerController.ts',
      'src/player/Collision.ts',
      'src/world/villageLayout.ts',
      'src/config.ts',
    ],
  },
  G2: {
    name: 'No errors',
    checkCmd: 'npm run test:e2e -- console',
    files: [
      'src/main.ts',
      'src/atmosphere/PostProcessing.ts',
      'src/world/textureAtlas.ts',
      'src/world/ChunkManager.ts',
    ],
  },
  G3: {
    name: 'Pause and resume',
    checkCmd: 'npm run test:e2e -- pause',
    files: [
      'src/main.ts',
      'src/ui/PauseOverlay.ts',
      'src/ui/SettingsMenu.ts',
      'src/player/PlayerController.ts',
    ],
  },
  G4: {
    name: 'Frame rate',
    checkCmd: 'npm run bench',
    files: [
      'src/world/ChunkManager.ts',
      'src/world/PropsManager.ts',
      'src/atmosphere/PostProcessing.ts',
      'src/atmosphere/DayNightCycle.ts',
      'src/atmosphere/Effects.ts',
    ],
  },
  G5: {
    name: 'Load time',
    checkCmd: 'npm run bench -- load',
    files: [
      'src/main.ts',
      'src/world/ChunkManager.ts',
      'src/world/terrainGen.ts',
      'src/world/greedyMesher.ts',
      'src/config.ts',
    ],
  },
  G6: {
    name: 'Visual match',
    checkCmd: null, // Human review per goal.md (no auto-pass)
    files: [
      'src/world/textureAtlas.ts',
      'src/world/PropsManager.ts',
      'src/world/terrainGen.ts',
      'src/atmosphere/DayNightCycle.ts',
      'src/atmosphere/Effects.ts',
      'src/atmosphere/PostProcessing.ts',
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
    goal: null,
    reviewOnly: false,
    skipVision: false,
    listModels: false,
    maxIterations: null,
    model: null,
    visionModel: null,
    codeModel: null,
    help: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--help' || a === '-h') opts.help = true;
    else if (a === '--review-only') opts.reviewOnly = true;
    else if (a === '--skip-vision') opts.skipVision = true;
    else if (a === '--list-models') opts.listModels = true;
    else if (a === '--goal' && argv[i + 1]) opts.goal = argv[++i].toUpperCase();
    else if (a.startsWith('--goal=')) opts.goal = a.split('=')[1].toUpperCase();
    else if (a === '--max-iterations' && argv[i + 1]) opts.maxIterations = Number(argv[++i]);
    else if (a.startsWith('--max-iterations=')) opts.maxIterations = Number(a.split('=')[1]);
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
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

function buildFallbackChain(primary, fallbacks) {
  const seen = new Set();
  const chain = [];
  for (const id of [primary, ...fallbacks]) {
    if (!id || seen.has(id)) continue;
    seen.add(id);
    chain.push(id);
  }
  return chain;
}

function resolveModels(opts) {
  const sharedOverride = opts.model || process.env.OPENROUTER_MODEL || null;

  const visionPrimary =
    opts.visionModel ||
    opts.model ||
    process.env.OPENROUTER_VISION_MODEL ||
    sharedOverride ||
    DEFAULT_VISION_MODEL;
  const visionFallbacks = opts.visionModel || opts.model
    ? []
    : parseModelList(process.env.OPENROUTER_VISION_FALLBACKS);

  const codePrimary =
    opts.codeModel ||
    opts.model ||
    process.env.OPENROUTER_CODE_MODEL ||
    sharedOverride ||
    DEFAULT_CODE_MODEL;
  const codeFallbacks = opts.codeModel || opts.model
    ? []
    : parseModelList(process.env.OPENROUTER_CODE_FALLBACKS);

  return {
    visionPrimary,
    visionChain: buildFallbackChain(visionPrimary, visionFallbacks),
    codePrimary,
    codeChain: buildFallbackChain(codePrimary, codeFallbacks),
  };
}

function printHelp() {
  console.log(`
OpenRouter Dual-Model Vision + Coding Agent for Voxel Forest Village

Stage 1 (Vision Reviewer): views screenshots vs reference/reference.jpg and writes a fix brief.
Stage 2 (Coding Fixer):    pure text/code model applies minimal search/replace edits to src/.

Usage:
  node scripts/openrouter-agent.mjs [options]
  npm run agent -- [options]
  npm run agent:review -- [options]
  npm run agent:models

Options:
  --goal <G1..G6>          Select a goal from goal.md (default: first unchecked goal)
  --vision-model <id>      Override Stage 1 vision reviewer model
  --code-model <id>        Override Stage 2 coding fixer model
  --model <id>             Override both roles with a single model
  --skip-vision            Skip Stage 1 screenshot analysis (fast code-only loop)
  --review-only            Print vision review & suggested edits without modifying files
  --list-models            Query OpenRouter /api/v1/models and show vision & coding candidates
  --max-iterations <N>     Max test->fix loop iterations (default: OPENROUTER_MAX_ITERATIONS or 5)
  --help, -h               Show this help message

Environment (.env):
  OPENROUTER_API_KEY            Required API key from https://openrouter.ai/keys
  OPENROUTER_VISION_MODEL       Stage 1 vision model (default: ${DEFAULT_VISION_MODEL})
  OPENROUTER_VISION_FALLBACKS   Comma-separated fallback vision models
  OPENROUTER_CODE_MODEL         Stage 2 coding model (default: ${DEFAULT_CODE_MODEL})
  OPENROUTER_CODE_FALLBACKS     Comma-separated fallback coding models
  OPENROUTER_MODEL              Optional single-model fallback if role vars are unset
  OPENROUTER_MAX_ITERATIONS
  OPENROUTER_AUTO_APPLY         "true" or "false"
`);
}

function detectNextGoal() {
  if (!existsSync(GOAL_FILE)) return 'G1';
  const text = readFileSync(GOAL_FILE, 'utf8');
  const match = text.match(/^- \[ \] (G[1-6])\b/m);
  return match ? match[1] : 'G6';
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

function imageToDataUrl(filePath, mimeType) {
  if (!existsSync(filePath)) return null;
  const buf = readFileSync(filePath);
  return `data:${mimeType};base64,${buf.toString('base64')}`;
}

function isEditablePath(relPath) {
  const normalized = relPath.replace(/\\/g, '/').replace(/^\.\//, '');
  if (normalized.includes('..') || path.isAbsolute(relPath)) return false;
  if (normalized === 'index.html') return true;
  if (normalized.startsWith('src/')) return true;
  return false;
}

function readFilesBlock(relPaths) {
  const parts = [];
  for (const rel of relPaths) {
    const clean = rel.replace(/\\/g, '/').replace(/^\.\//, '');
    if (!isEditablePath(clean)) continue;
    const full = path.join(ROOT, clean);
    if (!existsSync(full)) continue;
    const text = readFileSync(full, 'utf8');
    parts.push(`--- FILE: ${clean} ---\n${text}`);
  }
  return parts.join('\n\n');
}

function logProgress(entry) {
  if (!existsSync(PROGRESS_FILE)) return;
  const stamp = new Date().toISOString();
  appendFileSync(PROGRESS_FILE, `\n- \`${stamp}\` — ${entry}\n`, 'utf8');
}

async function listModels(opts) {
  const modelsCfg = resolveModels(opts);
  console.log('Configured dual-model pipeline:');
  console.log(`  Vision primary:   ${modelsCfg.visionPrimary}`);
  if (modelsCfg.visionChain.length > 1) {
    console.log(`  Vision fallbacks: ${modelsCfg.visionChain.slice(1).join(', ')}`);
  }
  console.log(`  Code primary:     ${modelsCfg.codePrimary}`);
  if (modelsCfg.codeChain.length > 1) {
    console.log(`  Code fallbacks:   ${modelsCfg.codeChain.slice(1).join(', ')}`);
  }
  console.log('');

  const apiKey = process.env.OPENROUTER_API_KEY;
  const headers = {};
  if (apiKey && apiKey !== 'your-openrouter-api-key-here') {
    headers.Authorization = `Bearer ${apiKey}`;
  }

  const res = await fetch('https://openrouter.ai/api/v1/models', { headers });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Failed to fetch OpenRouter models (${res.status}): ${body.slice(0, 300)}`);
  }
  const payload = await res.json();
  const all = Array.isArray(payload.data) ? payload.data : [];

  const isVision = (m) => {
    const mods = m.architecture?.input_modalities;
    if (Array.isArray(mods)) return mods.includes('image');
    const modality = String(m.architecture?.modality || '');
    return modality.includes('image');
  };

  const formatRow = (m) => {
    const ctx = m.context_length ? `${Math.round(m.context_length / 1000)}k` : '?';
    const promptPrice = m.pricing?.prompt ? `$${(Number(m.pricing.prompt) * 1e6).toFixed(2)}/M in` : '';
    return `  - ${m.id} (${ctx}${promptPrice ? `, ${promptPrice}` : ''})`;
  };

  const visionCandidates = all.filter(
    (m) =>
      isVision(m) &&
      /(gemini|gpt-4o|gpt-4\.1|claude|qwen.*vl|llama.*vision|pixtral)/i.test(m.id),
  );
  const codeCandidates = all.filter((m) =>
    /(claude.*sonnet|claude.*opus|deepseek|qwen.*coder|codestral|gemini-2\.5|gpt-4\.1|o3|o4)/i.test(
      m.id,
    ),
  );

  console.log(`Available Vision-Capable Models (${visionCandidates.length} matched):`);
  for (const m of visionCandidates.slice(0, 20)) console.log(formatRow(m));

  console.log(`\nAvailable Coding / Reasoning Models (${codeCandidates.length} matched):`);
  for (const m of codeCandidates.slice(0, 20)) console.log(formatRow(m));

  console.log('\nTotal models on OpenRouter:', all.length);
  console.log('Set OPENROUTER_VISION_MODEL and OPENROUTER_CODE_MODEL in .env to any model ID above.');
}

async function callVisionModel({
  apiKey,
  modelChain,
  siteUrl,
  appName,
  goalId,
  goalConfig,
  checkResult,
  fileList,
  shots,
}) {
  const systemPrompt = [
    'You are Stage 1 (Vision Reviewer & Art Director) in a dual-model game QA pipeline.',
    'Inspect the live browser screenshots against the reference image, identify concrete visual, lighting, framing, fog, shader, or geometry issues, and write an actionable fix brief for Stage 2 (the Coding Model).',
    'Do NOT write full file patches. Only reference allowlisted paths inside src/ or index.html.',
    'Respond strictly as a single valid JSON object with no surrounding prose:',
    '{',
    '  "visual_review": "concise comparison of live screenshots vs reference image",',
    '  "issues": ["specific issue 1", "specific issue 2"],',
    '  "recommended_files": ["src/..."],',
    '  "fix_brief": "clear engineering instructions for the coding model"',
    '}',
  ].join('\n');

  const userContent = [
    {
      type: 'text',
      text: [
        `Target Goal: ${goalId} — ${goalConfig.name}`,
        `Check command: ${goalConfig.checkCmd ?? '(human review only — no auto-pass)'}`,
        checkResult
          ? `Check exit=${checkResult.status}\nSTDOUT:\n${checkResult.stdout.slice(0, 1500)}\nSTDERR:\n${checkResult.stderr.slice(0, 1000)}`
          : 'No automated check command for this goal.',
        `Currently loaded source files: ${fileList.join(', ')}`,
      ].join('\n\n'),
    },
  ];

  const refUrl = imageToDataUrl(REFERENCE_IMG, 'image/jpeg');
  if (refUrl) {
    userContent.push({ type: 'text', text: 'Reference image (target art style):' });
    userContent.push({ type: 'image_url', image_url: { url: refUrl } });
  }

  for (const shot of shots) {
    userContent.push({ type: 'text', text: `Live screenshot: shots/${shot.name}` });
    userContent.push({ type: 'image_url', image_url: { url: shot.url } });
  }

  return openRouterChat({
    apiKey,
    modelChain,
    siteUrl,
    appName,
    temperature: 0.25,
    requireVision: true,
    allowTextFallback: goalId !== 'G6',
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userContent },
    ],
  });
}

async function callCodeModel({
  apiKey,
  modelChain,
  siteUrl,
  appName,
  goalId,
  goalConfig,
  checkResult,
  fileList,
  visionReport,
  extraNote,
}) {
  const goalText = existsSync(GOAL_FILE) ? readFileSync(GOAL_FILE, 'utf8') : '';
  const filesContent = readFilesBlock(fileList);

  const systemPrompt = [
    'You are Stage 2 (Coding Fixer) in a dual-model Three.js / TypeScript QA pipeline.',
    'Using the goal spec, check output, optional Stage 1 Vision Reviewer brief, and source files, propose exact minimal search/replace fixes.',
    'STRICT RULES:',
    '- NEVER propose edits to goal.md, GOALS.md, tests/, scripts/, package.json, or .env.',
    '- Only edit files inside src/ or index.html.',
    '- Every edit must include an exact verbatim `search` substring from the file and its `replace` string.',
    '- If you need to inspect another file before editing, list it in `read_files`.',
    '- Respond strictly as a single valid JSON object with no surrounding prose:',
    '{',
    '  "summary": "brief diagnosis & plan",',
    '  "read_files": ["src/..."],',
    '  "edits": [{ "file": "src/...", "search": "exact text", "replace": "replacement text" }],',
    '  "done": false',
    '}',
  ].join('\n');

  const sections = [
    `Target Goal: ${goalId} — ${goalConfig.name}`,
    extraNote ? `Previous iteration note:\n${extraNote}` : '',
    `Check command: ${goalConfig.checkCmd ?? '(human review only — no auto-pass)'}`,
    checkResult
      ? `Exit code: ${checkResult.status}\nSTDOUT:\n${checkResult.stdout}\nSTDERR:\n${checkResult.stderr}`
      : 'No automated check command for this goal.',
    visionReport
      ? [
          '--- STAGE 1 VISION REVIEW ---',
          `Visual Review: ${visionReport.visual_review || '(none)'}`,
          Array.isArray(visionReport.issues) && visionReport.issues.length > 0
            ? `Issues:\n- ${visionReport.issues.join('\n- ')}`
            : '',
          visionReport.fix_brief ? `Fix Brief:\n${visionReport.fix_brief}` : '',
        ]
          .filter(Boolean)
          .join('\n')
      : '',
    `--- goal.md ---\n${goalText}`,
    `--- SOURCE FILES ---\n${filesContent}`,
  ]
    .filter(Boolean)
    .join('\n\n');

  return openRouterChat({
    apiKey,
    modelChain,
    siteUrl,
    appName,
    temperature: 0.15,
    requireVision: false,
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: sections },
    ],
  });
}

function collectScreenshots() {
  const found = [];
  for (const shotName of ['spawn.png', 'plaza.png', 'stream.png']) {
    const url = imageToDataUrl(path.join(SHOTS_DIR, shotName), 'image/png');
    if (url) found.push({ name: shotName, url });
  }
  return found;
}

function applyEdits(edits) {
  const backups = new Map();
  const applied = [];
  const skipped = [];

  for (const edit of edits || []) {
    if (
      !edit ||
      typeof edit.file !== 'string' ||
      typeof edit.search !== 'string' ||
      typeof edit.replace !== 'string'
    ) {
      skipped.push('Malformed edit entry');
      continue;
    }
    const rel = edit.file.replace(/\\/g, '/').replace(/^\.\//, '');
    if (!isEditablePath(rel)) {
      skipped.push(`Blocked disallowed path: ${rel}`);
      continue;
    }
    const full = path.join(ROOT, rel);
    if (!existsSync(full)) {
      skipped.push(`Missing file: ${rel}`);
      continue;
    }
    const current = readFileSync(full, 'utf8');
    if (!current.includes(edit.search)) {
      skipped.push(`Search snippet not found in ${rel}`);
      continue;
    }
    if (!backups.has(full)) backups.set(full, current);
    const updated = current.replace(edit.search, edit.replace);
    writeFileSync(full, updated, 'utf8');
    applied.push(rel);
  }

  return { backups, applied, skipped };
}

function rollback(backups) {
  for (const [full, original] of backups.entries()) {
    writeFileSync(full, original, 'utf8');
  }
}

async function main() {
  loadDotEnv();
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    printHelp();
    return;
  }

  if (opts.listModels) {
    await listModels(opts);
    return;
  }

  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey || apiKey === 'your-openrouter-api-key-here') {
    console.error(
      'Missing OPENROUTER_API_KEY. Copy .env.example to .env and add your OpenRouter API key.',
    );
    process.exit(1);
  }

  const models = resolveModels(opts);
  const maxIterations = opts.maxIterations || Number(process.env.OPENROUTER_MAX_ITERATIONS) || 5;
  const autoApply = !opts.reviewOnly && process.env.OPENROUTER_AUTO_APPLY !== 'false';
  const siteUrl = process.env.OPENROUTER_SITE_URL || 'http://localhost:5173';
  const appName = process.env.OPENROUTER_APP_NAME || 'Voxel Forest Village Agent';

  const goalId = opts.goal || detectNextGoal();
  const goalConfig = GOAL_CONFIG[goalId];
  if (!goalConfig) {
    console.error(`Unknown goal "${goalId}". Valid values: ${Object.keys(GOAL_CONFIG).join(', ')}`);
    process.exit(1);
  }

  console.log(`[agent] Goal: ${goalId} — ${goalConfig.name}`);
  console.log(
    `[agent] Vision chain: ${opts.skipVision ? '(skipped)' : models.visionChain.join(' -> ')}`,
  );
  console.log(`[agent] Code chain:   ${models.codeChain.join(' -> ')}`);
  console.log(
    `[agent] Mode: ${autoApply ? 'auto-fix loop' : 'review-only'} | Max iterations: ${maxIterations}`,
  );

  const fileList = new Set(goalConfig.files);
  let extraNote = '';

  for (let iter = 1; iter <= maxIterations; iter++) {
    console.log(`\n[agent] === Iteration ${iter}/${maxIterations} ===`);

    let checkResult = null;
    if (goalConfig.checkCmd) {
      console.log(`[agent] Running check: ${goalConfig.checkCmd}`);
      checkResult = runShell(goalConfig.checkCmd);
      console.log(`[agent] Check exit=${checkResult.status}`);
      if (checkResult.stdout) console.log(checkResult.stdout);
      if (checkResult.stderr) console.error(checkResult.stderr);

      if (checkResult.status === 0 && !opts.reviewOnly && goalId !== 'G6') {
        console.log(`[agent] Goal ${goalId} PASSED on iteration ${iter}.`);
        logProgress(
          `${goalId} (${goalConfig.name}) PASSED on iteration ${iter} (vision: \`${models.visionPrimary}\`, code: \`${models.codePrimary}\`).`,
        );
        return;
      }
    }

    // Stage 1: Vision Reviewer
    let visionReport = null;
    let visionServed = opts.skipVision ? 'skipped' : 'none';
    if (!opts.skipVision) {
      console.log('[agent] Capturing screenshots to /shots...');
      const shotRes = runShell('npm run shots');
      if (shotRes.status !== 0) {
        console.warn('[agent] Screenshot capture warning:', shotRes.stderr || shotRes.stdout);
      }

      const shots = collectScreenshots();
      if (shots.length > 0) {
        console.log(`[agent] Stage 1 — Vision review (${models.visionChain[0]})...`);
        try {
          const visionRes = await callVisionModel({
            apiKey,
            modelChain: models.visionChain,
            siteUrl,
            appName,
            goalId,
            goalConfig,
            checkResult,
            fileList: Array.from(fileList),
            shots,
          });
          visionServed = visionRes.servedModel;
          visionReport = visionRes.parsed;
          console.log(`[agent] Vision served by: ${visionServed}`);
          if (visionReport.visual_review) {
            console.log('[agent] Visual Review:', visionReport.visual_review);
          }
          if (Array.isArray(visionReport.issues) && visionReport.issues.length > 0) {
            console.log('[agent] Visual Issues:\n- ' + visionReport.issues.join('\n- '));
          }
          if (Array.isArray(visionReport.recommended_files)) {
            for (const f of visionReport.recommended_files) {
              if (typeof f === 'string' && isEditablePath(f)) fileList.add(f);
            }
          }
        } catch (err) {
          const status = err.status;
          if ((status === 400 || status === 404) && goalId !== 'G6') {
            console.warn(
              `[agent] Vision model rejected image input (${status}). Pick a vision-capable model for OPENROUTER_VISION_MODEL (try "npm run agent:models"). Continuing to Stage 2 without vision.`,
            );
            visionServed = `error-${status}`;
          } else {
            throw err;
          }
        }
      } else {
        console.warn('[agent] No screenshots found in /shots — skipping Stage 1 vision review.');
      }
    }

    // Stage 2: Coding Fixer (pure text/code)
    console.log(`[agent] Stage 2 — Code fix (${models.codeChain[0]})...`);
    const codeRes = await callCodeModel({
      apiKey,
      modelChain: models.codeChain,
      siteUrl,
      appName,
      goalId,
      goalConfig,
      checkResult,
      fileList: Array.from(fileList),
      visionReport,
      extraNote,
    });
    const codeServed = codeRes.servedModel;
    const reply = codeRes.parsed;
    console.log(`[agent] Code served by: ${codeServed}`);
    console.log('\n[agent] Summary:', reply.summary);

    if (Array.isArray(reply.read_files)) {
      for (const f of reply.read_files) {
        if (typeof f === 'string' && isEditablePath(f)) fileList.add(f);
      }
    }

    if (!autoApply) {
      console.log(`\n[agent] Suggested edits (${(reply.edits || []).length}):`);
      console.log(JSON.stringify(reply.edits || [], null, 2));
      logProgress(
        `${goalId} review-only run (vision: \`${visionServed}\`, code: \`${codeServed}\`): ${reply.summary}`,
      );
      return;
    }

    if (!reply.edits || reply.edits.length === 0) {
      if (goalId === 'G6' && reply.done) {
        logProgress(
          `${goalId} visual review complete (vision: \`${visionServed}\`, code: \`${codeServed}\`): ${reply.summary}`,
        );
        return;
      }
      extraNote =
        'No edits were returned. Either provide exact search/replace edits or request additional files via read_files.';
      continue;
    }

    const { backups, applied, skipped } = applyEdits(reply.edits);
    console.log(`[agent] Applied edits to: ${applied.join(', ') || '(none)'}`);
    if (skipped.length > 0) {
      console.warn(`[agent] Skipped edits:\n- ${skipped.join('\n- ')}`);
    }

    if (applied.length === 0) {
      extraNote = `Previous edits could not be applied:\n${skipped.join('\n')}`;
      continue;
    }

    console.log('[agent] Running typecheck (npx tsc --noEmit)...');
    const tscRes = runShell('npx tsc --noEmit');
    if (tscRes.status !== 0) {
      console.warn('[agent] Typecheck failed — rolling back edits for next iteration.');
      rollback(backups);
      extraNote = `TypeScript failed after your previous edits and they were rolled back:\n${tscRes.stdout}\n${tscRes.stderr}`;
      continue;
    }

    logProgress(
      `${goalId} iteration ${iter} (vision: \`${visionServed}\`, code: \`${codeServed}\`) edited [${applied.join(', ')}]: ${reply.summary}`,
    );
    extraNote = `Applied edits to ${applied.join(', ')}. Re-running verification now.`;

    if (goalId === 'G6') {
      runShell('npm run shots');
      console.log('[agent] G6 updated screenshots in /shots for human review.');
      return;
    }
  }

  console.error(`[agent] Reached max iterations (${maxIterations}) without passing ${goalId}.`);
  logProgress(
    `${goalId} reached max iterations (${maxIterations}) (vision: \`${models.visionPrimary}\`, code: \`${models.codePrimary}\`).`,
  );
  process.exitCode = 1;
}

main().catch((err) => {
  console.error(`[agent] ERROR: ${err.message}`);
  process.exitCode = 1;
});

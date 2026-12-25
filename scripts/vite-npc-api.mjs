import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { openRouterChat } from './openrouter-client.mjs';

const VALID_ACTIONS = new Set([
  'WORK_AT_SITE',
  'SOCIALIZE',
  'GREET_PLAYER',
  'SIT_ON_BENCH',
  'PATROL_VILLAGE',
  'GO_HOME_AND_REST',
  'FLEE_INDOORS',
]);

function loadDotEnv() {
  const envPath = path.resolve('.env');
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

function getBrainModelChain() {
  loadDotEnv();
  const primary =
    process.env.OPENROUTER_NPC_MODEL ||
    process.env.OPENROUTER_CODE_MODEL ||
    process.env.OPENROUTER_MODEL ||
    'openrouter/free';
  const fallbacks = (process.env.OPENROUTER_CODE_FALLBACKS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  return Array.from(new Set([primary, ...fallbacks]));
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk.toString();
      if (raw.length > 256 * 1024) {
        reject(new Error('Payload too large'));
      }
    });
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res, payload) {
  res.statusCode = 200;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

function readOptionalText(relPath, maxChars, fromTail = false) {
  try {
    const abs = path.resolve(relPath);
    if (!existsSync(abs)) return '';
    const text = readFileSync(abs, 'utf8');
    if (text.length <= maxChars) return text;
    return fromTail ? text.slice(-maxChars) : text.slice(0, maxChars);
  } catch {
    return '';
  }
}

const VALID_AGENT_IDS = new Set(['scout', 'lumen', 'keeper']);
const VALID_AGENT_TASKS = new Set([
  'follow',
  'chop_wood',
  'mine_stone',
  'harvest_crops',
  'light_area',
  'guard',
  'patrol',
]);

const AGENT_SPECIALTIES = {
  scout: 'You are [AI] Scout, the Movement & Physics specialist inside this voxel city. You track player controls, collisions, vehicles, FPS, chunk streaming, and navigation.',
  lumen: 'You are [AI] Lumen, the Lighting & Graphics specialist inside this voxel city. You track shaders, emissive neon bloom, shadows, fog, day/night cycle, particles, and visual quality.',
  keeper: 'You are [AI] Keeper, the World, Gameplay & UI specialist inside this voxel city. You track districts, NPCs, mobs, quests, survival mechanics, modals, and latest playtest findings.',
};

async function handleAgentChat(req, res) {
  loadDotEnv();
  const apiKey = process.env.OPENROUTER_API_KEY;
  let body = {};
  try {
    body = await readJsonBody(req);
  } catch {
    sendJson(res, { ok: false, fallback: true, latestSummary: '' });
    return;
  }

  const rawId = String(body?.agent?.id || 'scout').toLowerCase();
  const safeId = VALID_AGENT_IDS.has(rawId) ? rawId : 'scout';
  const latestSummary = readOptionalText('reports/playtest-summary.md', 1400, false);

  if (!apiKey || apiKey === 'your-openrouter-api-key-here') {
    sendJson(res, { ok: false, fallback: true, latestSummary });
    return;
  }

  const ownReport = readOptionalText(`reports/agents/${safeId}.json`, 1000, false);
  const recentProgress = readOptionalText('PROGRESS.md', 1200, true);
  const history = Array.isArray(body.history)
    ? body.history
        .slice(-6)
        .filter((h) => h && typeof h.text === 'string' && (h.role === 'user' || h.role === 'assistant'))
        .map((h) => ({ role: h.role, content: h.text.slice(0, 260) }))
    : [];

  const systemPrompt = [
    AGENT_SPECIALTIES[safeId],
    'You are physically standing inside the live 3D voxel game talking directly to the developer/player.',
    'You can ALSO accept work assignments when the player asks you to do a job.',
    `Valid assignedTask values ONLY: ${Array.from(VALID_AGENT_TASKS).join(', ')} (or null if no task was requested).`,
    'Answer ONLY using the provided live gameStatus telemetry and report excerpts. Do NOT invent metrics, bugs, or files.',
    'If a playtest summary mentions an older issue that looks fixed or stale, note its timestamp clearly.',
    'Keep replies crisp, honest, and helpful: 2-4 short sentences (<= 340 chars).',
    'Respond strictly as one JSON object: { "reply": "...", "statusTag": "Short <=24 char badge", "assignedTask": null }',
  ].join('\n');

  try {
    const modelChain = getBrainModelChain();
    const siteUrl = process.env.OPENROUTER_SITE_URL || 'http://localhost:5173';
    const appName = process.env.OPENROUTER_APP_NAME || 'Voxel Forest Village Agent Chat';

    const result = await Promise.race([
      openRouterChat({
        apiKey,
        modelChain,
        siteUrl,
        appName,
        temperature: 0.45,
        requireVision: false,
        messages: [
          { role: 'system', content: systemPrompt },
          ...history,
          {
            role: 'user',
            content: JSON.stringify({
              playerMessage: String(body.playerMessage || '').slice(0, 280),
              gameStatus: body.gameStatus || {},
              playtestSummary: latestSummary || 'none',
              agentReport: ownReport || 'none',
              recentProgress: recentProgress || 'none',
            }),
          },
        ],
      }),
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error('agent_chat_timeout')), 6500),
      ),
    ]);

    const reply =
      typeof result.parsed?.reply === 'string' && result.parsed.reply.trim()
        ? result.parsed.reply.trim().slice(0, 420)
        : null;
    if (!reply) {
      sendJson(res, { ok: false, fallback: true, latestSummary });
      return;
    }
    const statusTag =
      typeof result.parsed?.statusTag === 'string' && result.parsed.statusTag.trim()
        ? result.parsed.statusTag.trim().slice(0, 24)
        : null;
    const assignedTask =
      typeof result.parsed?.assignedTask === 'string' && VALID_AGENT_TASKS.has(result.parsed.assignedTask)
        ? result.parsed.assignedTask
        : null;

    sendJson(res, {
      ok: true,
      servedModel: result.servedModel,
      reply,
      statusTag,
      assignedTask,
      latestSummary,
    });
  } catch {
    sendJson(res, { ok: false, fallback: true, latestSummary });
  }
}

async function handleNpcBrain(req, res) {
  loadDotEnv();
  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey || apiKey === 'your-openrouter-api-key-here') {
    sendJson(res, { ok: false, fallback: true, reason: 'no_api_key', decisions: {} });
    return;
  }

  let body;
  try {
    body = await readJsonBody(req);
  } catch {
    sendJson(res, { ok: false, fallback: true, reason: 'bad_json', decisions: {} });
    return;
  }

  const villagers = Array.isArray(body.villagers) ? body.villagers : [];
  if (villagers.length === 0) {
    sendJson(res, { ok: true, decisions: {} });
    return;
  }

  const systemPrompt = [
    'You are the AI Director deciding autonomous Minecraft-style actions for villagers in a cozy sunlit forest village.',
    'Choose one valid action and a short natural speech bubble (<= 55 chars) for each villager based on timePhase, bellAlarm, mobsNearby, profession, personality, and recentMemory.',
    `Valid actions ONLY: ${Array.from(VALID_ACTIONS).join(', ')}.`,
    'Rules:',
    '- If bellAlarm is true or mobsNearby > 0, prioritize FLEE_INDOORS.',
    '- If timePhase is "night", prioritize GO_HOME_AND_REST (except vigilant guards who may PATROL_VILLAGE if safe).',
    '- If distToPlayer < 7, a friendly villager may GREET_PLAYER.',
    '- During "morning" or "day", mix WORK_AT_SITE, PATROL_VILLAGE, SOCIALIZE, and SIT_ON_BENCH.',
    'Respond strictly as one JSON object:',
    '{ "decisions": { "<npcId>": { "action": "WORK_AT_SITE", "speech": "Fresh herbs sprouting nicely!", "thought": "tending planters" } } }',
  ].join('\n');

  try {
    const modelChain = getBrainModelChain();
    const siteUrl = process.env.OPENROUTER_SITE_URL || 'http://localhost:5173';
    const appName = process.env.OPENROUTER_APP_NAME || 'Voxel Forest Village NPC Brain';

    const result = await openRouterChat({
      apiKey,
      modelChain,
      siteUrl,
      appName,
      temperature: 0.45,
      requireVision: false,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: JSON.stringify(body) },
      ],
    });

    const rawDecisions = result.parsed?.decisions || {};
    const cleaned = {};
    for (const [id, d] of Object.entries(rawDecisions)) {
      if (!d || typeof d !== 'object') continue;
      const action = VALID_ACTIONS.has(d.action) ? d.action : null;
      if (!action) continue;
      cleaned[id] = {
        action,
        speech: typeof d.speech === 'string' ? d.speech.slice(0, 70) : '',
        thought: typeof d.thought === 'string' ? d.thought.slice(0, 60) : '',
      };
    }

    sendJson(res, { ok: true, servedModel: result.servedModel, decisions: cleaned });
  } catch {
    sendJson(res, { ok: false, fallback: true, reason: 'upstream_unavailable', decisions: {} });
  }
}

async function handleNpcChat(req, res) {
  loadDotEnv();
  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey || apiKey === 'your-openrouter-api-key-here') {
    sendJson(res, { ok: false, fallback: true });
    return;
  }

  let body;
  try {
    body = await readJsonBody(req);
  } catch {
    sendJson(res, { ok: false, fallback: true });
    return;
  }

  const npc = body.npc || {};
  const systemPrompt = [
    `You roleplay as ${npc.name || 'Villager'}, a ${npc.role || 'Villager'} in Voxel Forest Village.`,
    `Personality: ${npc.personality || 'warm, helpful'}.`,
    'Keep replies warm, vivid, medieval-cozy, and concise (1-3 short sentences, <= 200 chars).',
    `Optionally pick a next action from: ${Array.from(VALID_ACTIONS).join(', ')}.`,
    'Respond strictly as JSON: { "reply": "...", "suggestedAction": "GREET_PLAYER" }',
  ].join('\n');

  try {
    const modelChain = getBrainModelChain();
    const siteUrl = process.env.OPENROUTER_SITE_URL || 'http://localhost:5173';
    const appName = process.env.OPENROUTER_APP_NAME || 'Voxel Forest Village NPC Chat';

    const result = await openRouterChat({
      apiKey,
      modelChain,
      siteUrl,
      appName,
      temperature: 0.6,
      requireVision: false,
      messages: [
        { role: 'system', content: systemPrompt },
        {
          role: 'user',
          content: JSON.stringify({
            timePhase: body.timePhase,
            currentAction: npc.action,
            recentMemory: npc.recentMemory,
            activeQuest: body.activeQuest,
            playerMessage: String(body.playerMessage || '').slice(0, 240),
          }),
        },
      ],
    });

    const reply =
      typeof result.parsed?.reply === 'string' && result.parsed.reply.trim()
        ? result.parsed.reply.trim().slice(0, 260)
        : null;
    if (!reply) {
      sendJson(res, { ok: false, fallback: true });
      return;
    }

    const suggestedAction = VALID_ACTIONS.has(result.parsed?.suggestedAction)
      ? result.parsed.suggestedAction
      : null;

    sendJson(res, {
      ok: true,
      servedModel: result.servedModel,
      reply,
      suggestedAction,
    });
  } catch {
    sendJson(res, { ok: false, fallback: true });
  }
}

function attachMiddleware(middlewares) {
  middlewares.use((req, res, next) => {
    if (req.method === 'POST' && req.url?.startsWith('/api/npc-brain')) {
      void handleNpcBrain(req, res);
      return;
    }
    if (req.method === 'POST' && req.url?.startsWith('/api/npc-chat')) {
      void handleNpcChat(req, res);
      return;
    }
    if (req.method === 'POST' && req.url?.startsWith('/api/agent-chat')) {
      void handleAgentChat(req, res);
      return;
    }
    next();
  });
}

export function npcBrainPlugin() {
  return {
    name: 'voxel-village-npc-brain-api',
    configureServer(server) {
      attachMiddleware(server.middlewares);
    },
    configurePreviewServer(server) {
      attachMiddleware(server.middlewares);
    },
  };
}

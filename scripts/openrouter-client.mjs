let cachedFreeModels = null;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function parseJsonResponse(raw) {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  try {
    return JSON.parse(candidate);
  } catch {
    const first = candidate.indexOf('{');
    const last = candidate.lastIndexOf('}');
    if (first !== -1 && last > first) {
      return JSON.parse(candidate.slice(first, last + 1));
    }
    throw new Error(`Model did not return valid JSON:\n${trimmed.slice(0, 500)}`);
  }
}

async function fetchFreeModels(apiKey) {
  if (cachedFreeModels) return cachedFreeModels;
  try {
    const headers = {};
    if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
    const res = await fetch('https://openrouter.ai/api/v1/models', { headers });
    if (!res.ok) return { vision: [], text: [] };
    const payload = await res.json();
    const all = Array.isArray(payload.data) ? payload.data : [];

    const isFree = (m) =>
      m.id.endsWith(':free') ||
      (Number(m.pricing?.prompt) === 0 && Number(m.pricing?.completion) === 0);

    const isVision = (m) => {
      const mods = m.architecture?.input_modalities;
      if (Array.isArray(mods)) return mods.includes('image');
      return String(m.architecture?.modality || '').includes('image');
    };

    const free = all.filter((m) => isFree(m) && m.id !== 'openrouter/free');
    const vision = free
      .filter(isVision)
      .sort((a, b) => (b.context_length || 0) - (a.context_length || 0))
      .map((m) => m.id);
    const text = free
      .filter((m) => /(qwen|deepseek|llama|gemini|gemma|mistral|nvidia|glm)/i.test(m.id))
      .sort((a, b) => (b.context_length || 0) - (a.context_length || 0))
      .map((m) => m.id);

    cachedFreeModels = { vision, text: text.length > 0 ? text : free.map((m) => m.id) };
    return cachedFreeModels;
  } catch {
    return { vision: [], text: [] };
  }
}

function stripImages(messages) {
  return messages.map((msg) => {
    if (!Array.isArray(msg.content)) return msg;
    const textParts = msg.content
      .filter((p) => p.type === 'text')
      .map((p) => p.text)
      .join('\n\n');
    return {
      ...msg,
      content: `${textParts}\n\n[Note: Vision endpoints were temporarily unavailable (503/429). Analyze using the telemetry and source details above.]`,
    };
  });
}

function isRetryableStatus(status) {
  return status === 429 || status === 500 || status === 502 || status === 503 || status === 504;
}

async function singleRequest({ apiKey, models, siteUrl, appName, messages, temperature }) {
  const body = { temperature, messages };
  if (models.length > 1) {
    body.models = models;
    body.route = 'fallback';
  } else {
    body.model = models[0];
  }

  const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      'HTTP-Referer': siteUrl,
      'X-Title': appName,
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const errText = await res.text();
    const err = new Error(`OpenRouter API error ${res.status}: ${errText.slice(0, 420)}`);
    err.status = res.status;
    err.body = errText;
    throw err;
  }

  const data = await res.json();
  const content = data.choices?.[0]?.message?.content;
  if (typeof content !== 'string' || !content.trim()) {
    const err = new Error('OpenRouter returned an empty response.');
    err.status = 502;
    throw err;
  }

  return {
    servedModel: data.model || models[0],
    parsed: parseJsonResponse(content),
  };
}

async function tryWithRetries(params, maxRetries = 2) {
  let lastErr;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await singleRequest(params);
    } catch (err) {
      lastErr = err;
      if (!isRetryableStatus(err.status) || attempt === maxRetries) {
        throw err;
      }
      const delayMs = 1500 * Math.pow(2, attempt);
      console.warn(
        `[openrouter] ${params.models[0]} returned ${err.status}; retrying in ${delayMs}ms (${attempt + 1}/${maxRetries})...`,
      );
      await sleep(delayMs);
    }
  }
  throw lastErr;
}

export async function openRouterChat({
  apiKey,
  modelChain,
  siteUrl,
  appName,
  messages,
  temperature = 0.2,
  requireVision = false,
  allowTextFallback = false,
}) {
  const usesFree = modelChain.some((m) => m === 'openrouter/free' || m.endsWith(':free'));

  // 1. Try caller's configured primary/fallback chain with retries
  let primaryErr = null;
  try {
    return await tryWithRetries(
      { apiKey, models: modelChain, siteUrl, appName, messages, temperature },
      1,
    );
  } catch (err) {
    primaryErr = err;
    if (!usesFree && !isRetryableStatus(err.status)) {
      throw err;
    }
  }

  // 2. If using free tier (or transient outage), rotate through live :free catalog models
  if (usesFree && (isRetryableStatus(primaryErr.status) || primaryErr.status === 404 || primaryErr.status === 400)) {
    const catalog = await fetchFreeModels(apiKey);
    const pool = (requireVision ? catalog.vision : catalog.text)
      .filter((id) => !modelChain.includes(id))
      .slice(0, 5);

    for (const candidate of pool) {
      console.warn(`[openrouter] Rotating to alternate free model: ${candidate}`);
      try {
        return await tryWithRetries(
          { apiKey, models: [candidate], siteUrl, appName, messages, temperature },
          1,
        );
      } catch (err) {
        primaryErr = err;
      }
    }

    // 3. Optional text-only fallback if all free vision models are currently down/rate-limited
    if (requireVision && allowTextFallback) {
      const textOnlyMessages = stripImages(messages);
      const textPool = catalog.text.filter((id) => !modelChain.includes(id)).slice(0, 4);
      console.warn(
        '[openrouter] Free vision endpoints are temporarily unavailable; falling back to text-only telemetry analysis...',
      );
      for (const candidate of textPool) {
        try {
          const result = await tryWithRetries(
            {
              apiKey,
              models: [candidate],
              siteUrl,
              appName,
              messages: textOnlyMessages,
              temperature,
            },
            1,
          );
          return { ...result, textFallbackUsed: true };
        } catch (err) {
          primaryErr = err;
        }
      }
    }
  }

  throw new Error(
    `${primaryErr?.message || 'OpenRouter request failed.'}\n\nTip: Free upstream providers on OpenRouter frequently hit 429/503 limits. Try again shortly or set reliable models in .env:\n  OPENROUTER_VISION_MODEL=google/gemini-2.5-flash\n  OPENROUTER_CODE_MODEL=anthropic/claude-sonnet-4`,
  );
}

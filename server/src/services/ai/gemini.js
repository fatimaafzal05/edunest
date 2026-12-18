// Google Gemini through its OpenAI-compatible endpoint (free tier: https://aistudio.google.com/apikey).
// Used instead of Claude when GEMINI_API_KEY is set and no Anthropic credentials are configured.
// Plain fetch (Node 18+), no extra dependency.

const BASE = () => (process.env.GEMINI_BASE_URL || 'https://generativelanguage.googleapis.com/v1beta/openai').replace(/\/$/, '');
// Flash-Lite: fast (~1-5 s per step), picks the right lookup tool, and has the most free-tier headroom.
export const GEMINI_MODEL = () => process.env.GEMINI_MODEL || 'gemini-flash-lite-latest';
// Used when the main model is overloaded (503), rate-limited (429) or hangs, which is common on the free tier.
const FALLBACK_MODEL = () => process.env.GEMINI_FALLBACK_MODEL ?? 'gemini-flash-latest';

// Gemini's function/response schemas reject some JSON Schema keywords that Claude accepts.
const DROP = new Set(['additionalProperties', '$schema', '$id', 'strict']);
export function cleanSchema(s) {
  if (Array.isArray(s)) return s.map(cleanSchema);
  if (!s || typeof s !== 'object') return s;
  return Object.fromEntries(Object.entries(s).filter(([k]) => !DROP.has(k)).map(([k, v]) => [k, cleanSchema(v)]));
}

/** Claude-style tool list ({name, description, input_schema}) -> OpenAI-style tools. */
export const toOpenAITools = (tools) => tools.map((t) => ({
  type: 'function',
  function: { name: t.name, description: t.description, parameters: cleanSchema(t.input_schema) },
}));

const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });

async function post(model, body) {
  try {
    const res = await fetch(`${BASE()}/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.GEMINI_API_KEY}` },
      body: JSON.stringify({ ...body, model }),
      signal: AbortSignal.timeout(25_000),
    });
    if (res.ok) return { ok: true, json: await res.json() };
    const text = await res.text();
    let msg = text;
    try { const j = JSON.parse(text); msg = (Array.isArray(j) ? j[0] : j)?.error?.message || text; } catch { /* keep raw text */ }
    return { ok: false, status: res.status, msg: String(msg).slice(0, 300) };
  } catch (e) {
    return { ok: false, status: 0, msg: e.name === 'TimeoutError' ? 'timed out' : e.message }; // network error or hang
  }
}

/**
 * One chat completion. On overload (5xx) or rate limit (429): one quick retry on the main model, then the
 * fallback model. A hang (timeout) goes straight to the fallback. Other errors (bad key, no free tier) fail at once.
 */
export async function chat(body) {
  const main = GEMINI_MODEL();
  const fallback = FALLBACK_MODEL();
  let last = await post(main, body);
  if (last.ok) return last.json;
  const transient = (r) => r.status === 0 || r.status === 429 || r.status >= 500;
  if (transient(last) && last.status !== 0) {
    await sleep(1500);
    last = await post(main, body);
    if (last.ok) return last.json;
  }
  if (transient(last) && fallback && fallback !== main) {
    last = await post(fallback, body);
    if (last.ok) return last.json;
  }
  throw new Error(`Gemini ${last.status}: ${last.msg}`);
}

/** Strip ```json fences some models add around JSON output. */
export const unfence = (t) => String(t || '').trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');

/**
 * Speech to text for voice notes, through Gemini's native endpoint (it accepts OGG/Opus, which WhatsApp uses).
 * Returns the transcript, or '' when there is no speech.
 */
export async function transcribeAudio(buffer, mimeType) {
  const mime = String(mimeType || 'audio/ogg').split(';')[0].trim() || 'audio/ogg';
  const body = {
    contents: [{
      role: 'user',
      parts: [
        { inline_data: { mime_type: mime, data: Buffer.from(buffer).toString('base64') } },
        { text: 'Transcribe this voice message from a parent or school owner in Pakistan. Write exactly what is said. If it is Urdu or Punjabi, write it in Roman Urdu (Urdu in English letters). If it is English, write English. Reply with only the transcript and nothing else. If there is no speech, reply with an empty string.' },
      ],
    }],
  };
  let last;
  for (const model of [GEMINI_MODEL(), FALLBACK_MODEL()].filter((m, i, a) => m && a.indexOf(m) === i)) {
    try {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(45_000),
      });
      const j = await res.json();
      if (res.ok) {
        const text = (j.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join('').trim();
        return text.replace(/^["']|["']$/g, '').trim();
      }
      last = new Error(`Gemini ${res.status}: ${String(j.error?.message || '').slice(0, 200)}`);
      if (!(res.status === 429 || res.status >= 500)) break;
    } catch (e) {
      last = e;
    }
  }
  throw last || new Error('transcription failed');
}

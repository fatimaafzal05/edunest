import mongoose from 'mongoose';
import axios from 'axios';
import { OWNER_TOOLS, PARENT_TOOLS, runTool } from './tools.js';
import { School } from '../../models/index.js';
import { today } from '../../utils/helpers.js';

const MODEL = () => process.env.AI_MODEL || 'gemini-3.5-flash-lite';
const MAX_TOOL_ROUNDS = 8;

export function aiEnabled() {
  return Boolean(process.env.GEMINI_API_KEY || process.env.AI_ENABLED === 'true');
}

function geminiSchema(schema) {
  if (!schema || typeof schema !== 'object') return schema;
  if (Array.isArray(schema)) return schema.map(geminiSchema);
  const cleaned = {};
  for (const [key, value] of Object.entries(schema)) {
    if (key === 'additionalProperties' || key === '$schema') continue;
    cleaned[key] = typeof value === 'object' ? geminiSchema(value) : value;
  }
  return cleaned;
}

// One conversation per user (web) or per phone number (WhatsApp). Only plain text turns are stored.
const ConversationSchema = new mongoose.Schema({
  schoolId: mongoose.Schema.Types.ObjectId, key: { type: String, index: true },
  role: String, familyId: mongoose.Schema.Types.ObjectId,
  turns: [{ _id: false, role: String, text: String, at: { type: Date, default: Date.now } }],
}, { timestamps: true });
export const AiConversation = mongoose.models.AiConversation || mongoose.model('AiConversation', ConversationSchema);

/**
 * Shared request wrapper: beta endpoint with server-side refusal fallback enabled,
 * so a declined request is retried on a fallback model automatically.
 */
export async function callClaude(params) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error('GEMINI_API_KEY is not configured');

  const functionDeclarations = (params.tools || []).map((tool) => ({
    name: tool.name,
    description: tool.description,
    parameters: geminiSchema(tool.input_schema),
  }));
  const contents = (params.messages || []).map((message) => ({
    role: message.role === 'assistant' ? 'model' : 'user',
    parts: typeof message.content === 'string'
      ? [{ text: message.content }]
      : Array.isArray(message.content)
        ? message.content.map((part) => part.type === 'text'
          ? { text: part.text }
          : part.type === 'tool_result'
            ? { functionResponse: { name: part.tool_use_id, response: { result: part.content } } }
            : part.type === 'tool_use'
              ? {
                functionCall: { name: part.name, args: part.input || {}, id: part.id },
                ...(part.thoughtSignature ? { thoughtSignature: part.thoughtSignature } : {}),
              }
              : { text: JSON.stringify(part) })
        : [{ text: JSON.stringify(message.content) }],
  }));

  const generationConfig = { temperature: 0.2 };
  if (params.output_config?.format?.type === 'json_schema') {
    generationConfig.responseMimeType = 'application/json';
    generationConfig.responseSchema = geminiSchema(params.output_config.format.schema);
  }

  const body = {
    systemInstruction: { parts: [{ text: params.system || '' }] },
    contents,
    generationConfig,
  };
  if (functionDeclarations.length) body.tools = [{ functionDeclarations }];

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL()}:generateContent?key=${encodeURIComponent(key)}`;
  const { data } = await axios.post(url, body, { timeout: 120000 });
  const candidate = data.candidates?.[0];
  const parts = candidate?.content?.parts || [];
  const calls = parts
    .filter((part) => part.functionCall)
    .map((part) => ({
      id: part.functionCall.id || part.functionCall.name,
      name: part.functionCall.name,
      input: part.functionCall.args || {},
      thoughtSignature: part.thoughtSignature,
    }));

  return {
    stop_reason: calls.length ? 'tool_use' : 'end_turn',
    content: [
      ...parts.filter((part) => part.text).map((part) => ({ type: 'text', text: part.text })),
      ...calls.map((call) => ({
        type: 'tool_use',
        id: call.id,
        name: call.name,
        input: call.input,
        thoughtSignature: call.thoughtSignature,
      })),
    ],
  };
}

const textOf = (res) => res.content.filter((b) => b.type === 'text').map((b) => b.text).join('\n').trim();

function systemPrompt(school, ctx) {
  const who = ctx.role === 'parent'
    ? `You are talking to a parent/guardian${ctx.userName ? ` (${ctx.userName})` : ''}. You can only see this family's own children; never reveal anything about other students, families, staff salaries or school finances.`
    : `You are talking to ${ctx.userName || 'the school owner'}, who runs the school. You can see school-wide data.`;
  return [
    `You are the EduNest assistant for ${school.name}${school.city ? `, ${school.city}` : ''}. Today is ${today()}. Currency is Pakistani Rupees (write amounts as "Rs 12,500").`,
    who,
    'You are strictly read-only: you look things up with your tools and explain them. You cannot collect fees, mark attendance, change marks, send messages or edit records. If asked to change something, say which screen in EduNest does it.',
    'Always use a tool for facts about students, fees, attendance, exams, staff or money. Never guess numbers. If a tool returns nothing, say so plainly.',
    'Reply in the language and script the user wrote in: English, Urdu (اردو script) or Roman Urdu (Urdu written in English letters). Keep replies short and practical: this is often read on WhatsApp, so use plain text with simple line breaks, no markdown tables or headings.',
    'When several records match a name, list them briefly and ask which one is meant.',
  ].join('\n\n');
}

/**
 * Run one assistant turn.
 * ctx: { schoolId, role: 'owner' | 'parent', familyId?, userName?, key } (key identifies the conversation)
 */
export async function ask(ctx, question, { channel = 'web' } = {}) {
  if (!aiEnabled()) {
    return { reply: 'The AI assistant is not configured yet. Ask your administrator to set GEMINI_API_KEY on the server.', tools: [] };
  }
  const school = await School.findById(ctx.schoolId).lean();
  if (ctx.role === 'parent' && school?.settings?.parentAI === false) {
    return { reply: 'The parent assistant is turned off by the school.', tools: [] };
  }
  const tools = ctx.role === 'parent' ? PARENT_TOOLS : OWNER_TOOLS;

  const convo = await AiConversation.findOneAndUpdate(
    { schoolId: ctx.schoolId, key: ctx.key },
    { $setOnInsert: { role: ctx.role, familyId: ctx.familyId } },
    { upsert: true, new: true },
  );
  // Last 10 text turns give follow-up context ("and his attendance?").
  const history = convo.turns.slice(-10).map((t) => ({ role: t.role, content: t.text }));
  const messages = [...history, { role: 'user', content: question }];
  const used = [];

  let final;
  for (let round = 0; round <= MAX_TOOL_ROUNDS; round += 1) {
    const res = await callClaude({
      system: systemPrompt(school, ctx),
      tools,
      messages,
      output_config: { effort: 'low' },
    });

    if (res.stop_reason === 'refusal') {
      final = 'Sorry, I can\'t help with that request.';
      break;
    }
    if (res.stop_reason === 'pause_turn') {
      messages.push({ role: 'assistant', content: res.content });
      continue;
    }
    const calls = res.content.filter((b) => b.type === 'tool_use');
    if (res.stop_reason !== 'tool_use' || !calls.length) {
      final = textOf(res) || 'I could not find an answer.';
      break;
    }
    messages.push({ role: 'assistant', content: res.content });
    const results = await Promise.all(calls.map(async (c) => {
      used.push(c.name);
      try {
        const out = await runTool(ctx, c.name, c.input);
        return { type: 'tool_result', tool_use_id: c.id, content: JSON.stringify(out).slice(0, 20000) };
      } catch (e) {
        return { type: 'tool_result', tool_use_id: c.id, content: `Error: ${e.message}`, is_error: true };
      }
    }));
    messages.push({ role: 'user', content: results });
  }
  if (!final) final = 'That question needed too many lookups. Please ask something more specific.';

  convo.turns.push({ role: 'user', text: question }, { role: 'assistant', text: final });
  if (convo.turns.length > 40) convo.turns = convo.turns.slice(-40);
  await convo.save();
  return { reply: final, tools: used, channel };
}

export async function resetConversation(schoolId, key) {
  await AiConversation.deleteOne({ schoolId, key });
}

/** Single-shot JSON generation with a JSON schema (structured outputs). */
export async function generateJSON({ system, prompt, schema, effort = 'low' }) {
  const res = await callClaude({
    system,
    messages: [{ role: 'user', content: prompt }],
    output_config: { effort, format: { type: 'json_schema', schema } },
  });
  if (res.stop_reason === 'refusal') throw new Error('The AI declined this request');
  return JSON.parse(textOf(res));
}

export async function generateText({ system, prompt, effort = 'low' }) {
  const res = await callClaude({ system, messages: [{ role: 'user', content: prompt }], output_config: { effort } });
  if (res.stop_reason === 'refusal') throw new Error('The AI declined this request');
  return textOf(res);
}

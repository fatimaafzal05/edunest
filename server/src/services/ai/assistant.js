import Anthropic from '@anthropic-ai/sdk';
import mongoose from 'mongoose';
import { OWNER_TOOLS, PARENT_TOOLS, runTool } from './tools.js';
import { School } from '../../models/index.js';
import { today } from '../../utils/helpers.js';
import * as gemini from './gemini.js';

const MODEL = () => process.env.AI_MODEL || 'claude-opus-5-5';
const MAX_TOOL_ROUNDS = 8;

let client;
const anthropicConfigured = () => Boolean(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN || process.env.ANTHROPIC_PROFILE || process.env.AI_ENABLED === 'true');

/** 'anthropic' | 'gemini' | null. AI_PROVIDER forces one; otherwise Claude wins when both are configured. */
export function aiProvider() {
  const forced = String(process.env.AI_PROVIDER || '').toLowerCase();
  if (forced === 'gemini') return process.env.GEMINI_API_KEY ? 'gemini' : null;
  if (forced === 'anthropic') return anthropicConfigured() ? 'anthropic' : null;
  if (anthropicConfigured()) return 'anthropic';
  if (process.env.GEMINI_API_KEY) return 'gemini';
  return null;
}
export const aiModel = () => (aiProvider() === 'gemini' ? gemini.GEMINI_MODEL() : MODEL());
export function aiEnabled() {
  return aiProvider() !== null;
}
function claude() {
  if (!client) client = new Anthropic(); // resolves ANTHROPIC_API_KEY or an `ant auth login` profile
  return client;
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
  const res = await claude().beta.messages.create({
    model: MODEL(),
    max_tokens: 16000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    ...params,
  });
  return res;
}

const textOf = (msg) => msg.content.filter((b) => b.type === 'text').map((b) => b.text).join('\n').trim();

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
    return { reply: 'The AI assistant is not configured yet. Ask your administrator to set ANTHROPIC_API_KEY or GEMINI_API_KEY on the server.', tools: [] };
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
  if (aiProvider() === 'gemini') final = await geminiLoop(ctx, systemPrompt(school, ctx), tools, messages, used);
  else for (let round = 0; round <= MAX_TOOL_ROUNDS; round += 1) {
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

/** The same read-only tool loop as above, in the OpenAI chat format Gemini's compatible endpoint uses. */
async function geminiLoop(ctx, system, tools, history, used) {
  const messages = [{ role: 'system', content: system }, ...history];
  const oaTools = gemini.toOpenAITools(tools);
  for (let round = 0; round <= MAX_TOOL_ROUNDS; round += 1) {
    const res = await gemini.chat({ messages, tools: oaTools });
    const choice = res.choices?.[0];
    const msg = choice?.message || {};
    const calls = msg.tool_calls || [];
    if (!calls.length) {
      if (choice?.finish_reason === 'content_filter') return 'Sorry, I can\'t help with that request.';
      return String(msg.content || '').trim() || 'I could not find an answer.';
    }
    // Send the assistant message back unchanged: it can carry Gemini's thought signatures.
    messages.push(msg);
    const results = await Promise.all(calls.map(async (c) => {
      used.push(c.function.name);
      let content;
      try {
        const input = c.function.arguments ? JSON.parse(c.function.arguments) : {};
        content = JSON.stringify(await runTool(ctx, c.function.name, input)).slice(0, 20000);
      } catch (e) {
        content = `Error: ${e.message}`;
      }
      return { role: 'tool', tool_call_id: c.id, content };
    }));
    messages.push(...results);
  }
  return null; // caller turns this into "too many lookups"
}

export async function resetConversation(schoolId, key) {
  await AiConversation.deleteOne({ schoolId, key });
}

/** Single-shot JSON generation with a JSON schema (structured outputs). */
export async function generateJSON({ system, prompt, schema, effort = 'low' }) {
  if (aiProvider() === 'gemini') {
    const res = await gemini.chat({
      messages: [{ role: 'system', content: system }, { role: 'user', content: prompt }],
      response_format: { type: 'json_schema', json_schema: { name: 'result', schema: gemini.cleanSchema(schema) } },
      ...(effort === 'low' ? {} : { reasoning_effort: 'medium' }), // Gemini answers fastest with its own default thinking
    });
    return JSON.parse(gemini.unfence(res.choices?.[0]?.message?.content));
  }
  const res = await callClaude({
    system,
    messages: [{ role: 'user', content: prompt }],
    output_config: { effort, format: { type: 'json_schema', schema } },
  });
  if (res.stop_reason === 'refusal') throw new Error('The AI declined this request');
  return JSON.parse(textOf(res));
}

export async function generateText({ system, prompt, effort = 'low' }) {
  if (aiProvider() === 'gemini') {
    const res = await gemini.chat({
      messages: [{ role: 'system', content: system }, { role: 'user', content: prompt }],
      ...(effort === 'low' ? {} : { reasoning_effort: 'medium' }), // Gemini answers fastest with its own default thinking
    });
    return String(res.choices?.[0]?.message?.content || '').trim();
  }
  const res = await callClaude({ system, messages: [{ role: 'user', content: prompt }], output_config: { effort } });
  if (res.stop_reason === 'refusal') throw new Error('The AI declined this request');
  return textOf(res);
}

// Machine-to-machine endpoints for WAHA, Chatwoot and n8n (X-Integration-Key header),
// plus the public online admission form.
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { School, Family, User, Outbox, Inquiry, Thread, Student } from '../models/index.js';
import { integrationAuth, auth } from '../middleware/auth.js';
import { asyncH, normalizePhone, money } from '../utils/helpers.js';
import { ask, aiEnabled, aiProvider, aiModel } from '../services/ai/assistant.js';
import { classifyMessage, weeklySummary, draftFeeReminder } from '../services/ai/features.js';
import { notify, wahaSendText, wahaStatus, phoneFromChatId, retryFailed } from '../services/whatsapp.js';
import { chatwootEnabled, replyInConversation, privateNote, handoffToHuman, addLabels, downloadAttachment } from '../services/chatwoot.js';
import { transcribeAudio } from '../services/ai/gemini.js';
import { defaulters, applyLateFees } from '../services/fees.js';

const r = Router();

// Match the 10 trailing digits so 0300..., +92300... and 92300... are the same person.
const tail = (p) => normalizePhone(p).slice(-10);

/** Work out who is messaging: the owner, a parent family, or unknown. */
export async function identify(phone) {
  const t = tail(phone);
  if (t.length < 10) return null;
  const re = new RegExp(`${t}$`);
  const owner = await User.findOne({ active: true, phone: re, $or: [{ role: 'owner' }, { permissions: 'ai.owner' }] }).lean();
  if (owner) return { schoolId: owner.schoolId, role: 'owner', userName: owner.name, key: `wa:${t}` };
  const school = await School.findOne({ ownerPhone: re }).lean();
  if (school) return { schoolId: school._id, role: 'owner', userName: 'Owner', key: `wa:${t}` };
  const fam = await Family.findOne({ $or: [{ whatsapp: re }, { phone: re }] }).lean();
  if (fam && await Student.exists({ familyId: fam._id, status: 'active' })) {
    return { schoolId: fam.schoolId, role: 'parent', familyId: fam._id, userName: fam.guardianName, key: `wa:${t}` };
  }
  return null;
}

/**
 * Core inbound handler used by both WAHA/n8n and Chatwoot.
 * Parents' messages that need a person (leave, complaints, urgent) go to the helpdesk instead of the AI.
 */
export async function handleInbound(phone, text) {
  const who = await identify(phone);
  if (!who) {
    return { reply: 'Assalam o Alaikum! This number is not registered with the school. Please contact the school office to link your WhatsApp number.', handled: 'unknown' };
  }
  if (!aiEnabled()) return { reply: null, handled: 'ai_disabled', who };

  if (who.role === 'parent') {
    let triage = null;
    try { triage = await classifyMessage(text); } catch { triage = null; }
    if (triage?.needs_human) {
      const child = await Student.findOne({ familyId: who.familyId, status: 'active' }).lean();
      let t = await Thread.findOne({ schoolId: who.schoolId, familyId: who.familyId, status: 'open' });
      if (!t) t = new Thread({ schoolId: who.schoolId, familyId: who.familyId, studentId: child?._id, subject: `WhatsApp: ${triage.intent}${triage.urgency === 'high' ? ' (urgent)' : ''}`, messages: [] });
      t.messages.push({ from: 'parent', name: who.userName, text });
      t.lastMessageAt = new Date();
      await t.save();
      return { reply: 'Shukriya! Your message has been passed to the school staff and they will reply soon. / آپ کا پیغام اسکول کے عملے کو بھیج دیا گیا ہے۔', handled: 'helpdesk', triage, who, threadId: t._id };
    }
  }
  try {
    const { reply, tools } = await ask(who, text, { channel: 'whatsapp' });
    return { reply, handled: 'ai', tools, who };
  } catch (err) {
    // AI provider down, out of quota or misconfigured: answer politely instead of failing the webhook.
    console.error('AI error on inbound message:', err.message);
    return { reply: 'Sorry, the assistant is not available right now. Please try again later or contact the school office.', handled: 'ai_error', who };
  }
}

// ---------- WhatsApp inbound (WAHA webhook directly, or forwarded by n8n) ----------
r.post('/whatsapp/inbound', integrationAuth, asyncH(async (req, res) => {
  // Accepts the raw WAHA "message" event or a simplified { phone, text }.
  const p = req.body.payload || req.body;
  if (req.body.event && req.body.event !== 'message') return res.json({ ignored: true });
  if (p.fromMe || String(p.from || '').endsWith('@g.us')) return res.json({ ignored: true });
  const phone = p.phone || phoneFromChatId(p.from);
  const text = String(p.text || p.body || '').trim();
  if (!phone || !text) return res.json({ ignored: true });

  const out = await handleInbound(phone, text);
  // ?send=1 makes the backend reply through WAHA itself; otherwise n8n sends the returned reply.
  if (out.reply && (req.query.send === '1' || req.body.send === true)) {
    try { await wahaSendText(phone, out.reply); } catch (e) { out.sendError = e.message; }
  }
  res.json({ to: normalizePhone(phone), chatId: `${normalizePhone(phone)}@c.us`, reply: out.reply, handled: out.handled, tools: out.tools, triage: out.triage });
}));

// ---------- Chatwoot Agent Bot webhook ----------
// Set as the Agent Bot "Outgoing URL" in Chatwoot: https://<api>/api/integrations/chatwoot/bot?key=<INTEGRATION_API_KEY>
r.post('/chatwoot/bot', integrationAuth, asyncH(async (req, res) => {
  const e = req.body;
  res.json({ received: true }); // reply asynchronously so Chatwoot doesn't time out
  if (e.event !== 'message_created' || e.message_type !== 'incoming' || !chatwootEnabled()) return;
  const conversationId = e.conversation?.id;
  if (e.conversation?.status && e.conversation.status !== 'pending') return; // a human already owns it
  const phone = e.sender?.phone_number || e.conversation?.meta?.sender?.phone_number;
  // No phone number: not a WhatsApp contact (e.g. WAHA's "WhatsApp Integration" status/command conversation).
  // Answering it would make WAHA treat the reply as a command, so leave it alone.
  if (!phone || normalizePhone(phone).length < 10) return;
  try {
    let text = String(e.content || '').trim();
    // Voice notes arrive as an audio attachment: transcribe it and treat the transcript as the message.
    const audio = (e.attachments || []).find((a) => a.file_type === 'audio' && a.data_url);
    if (audio) {
      let transcript = '';
      try {
        if (!process.env.GEMINI_API_KEY) throw new Error('voice notes need GEMINI_API_KEY');
        const { buffer, mimeType } = await downloadAttachment(audio.data_url);
        transcript = await transcribeAudio(buffer, mimeType);
      } catch (err) {
        console.error('voice note transcription failed:', err.message);
      }
      if (!transcript) {
        await replyInConversation(conversationId, 'Sorry, I could not understand the voice message. Please type your question or try again. / معذرت، وائس میسج سمجھ نہیں آیا، براہ کرم لکھ کر بھیجیں۔');
        return;
      }
      await privateNote(conversationId, `🎤 Voice note transcript: "${transcript}"`);
      text = [text, transcript].filter(Boolean).join('\n');
    }
    if (!text) return; // stickers, images etc. without text: leave for staff
    const out = await handleInbound(phone, text);
    if (out.handled === 'helpdesk') {
      await privateNote(conversationId, `EduNest AI: needs a person (${out.triage?.intent}, urgency ${out.triage?.urgency}). Logged to helpdesk.`);
      await addLabels(conversationId, ['needs-human', out.triage?.intent].filter(Boolean));
      if (out.reply) await replyInConversation(conversationId, out.reply);
      await handoffToHuman(conversationId);
    } else if (out.reply) {
      await replyInConversation(conversationId, out.reply);
      if (out.handled === 'unknown') await handoffToHuman(conversationId);
    } else {
      await handoffToHuman(conversationId);
    }
  } catch (err) {
    console.error('chatwoot bot error', err.message);
    try { await handoffToHuman(conversationId); } catch { /* ignore */ }
  }
}));

// ---------- n8n scheduled jobs ----------
r.post('/n8n/fee-reminders', integrationAuth, asyncH(async (req, res) => {
  const schools = req.body.schoolId ? [await School.findById(req.body.schoolId).lean()] : await School.find().lean();
  const out = [];
  for (const s of schools) {
    const rows = await defaulters(s._id, { minAmount: Number(req.body.minAmount) || 1 });
    const messages = [];
    for (const d of rows) {
      const to = d.family?.whatsapp || d.family?.phone;
      if (!to) continue;
      let body = null;
      if (req.body.ai && aiEnabled()) { try { body = await draftFeeReminder(s._id, d, req.body.lang || 'roman_urdu'); } catch { body = null; } }
      body = body || `Dear ${d.family.guardianName}, fee of ${money(d.due)} (${d.months.join(', ')}) is pending. Kindly pay at the earliest. - ${s.name}`;
      // returnOnly lets n8n do the sending (with its own throttling) instead of the backend.
      if (req.body.returnOnly) messages.push({ to: normalizePhone(to), chatId: `${normalizePhone(to)}@c.us`, body });
      else await notify(s._id, { to, body, kind: 'fee_reminder', meta: { familyId: d.familyId } });
    }
    out.push({ school: s.name, defaulters: rows.length, messages });
  }
  res.json(out);
}));

r.post('/n8n/weekly-summary', integrationAuth, asyncH(async (req, res) => {
  const schools = req.body.schoolId ? [await School.findById(req.body.schoolId).lean()] : await School.find().lean();
  const out = [];
  for (const s of schools) {
    if (!aiEnabled()) { out.push({ school: s.name, error: 'AI not configured' }); continue; }
    const { text } = await weeklySummary(s._id);
    if (s.ownerPhone && !req.body.returnOnly) await notify(s._id, { to: s.ownerPhone, body: text, kind: 'summary' });
    out.push({ school: s.name, to: normalizePhone(s.ownerPhone), chatId: s.ownerPhone ? `${normalizePhone(s.ownerPhone)}@c.us` : null, text });
  }
  res.json(out);
}));

r.post('/n8n/late-fees', integrationAuth, asyncH(async (req, res) => {
  const schools = await School.find().lean();
  const out = [];
  for (const s of schools) out.push({ school: s.name, applied: await applyLateFees(s._id) });
  res.json(out);
}));

r.post('/n8n/retry-failed', integrationAuth, asyncH(async (req, res) => res.json(await retryFailed())));

// n8n reports back whether a message it was handed actually went out.
r.post('/outbox/:id/status', integrationAuth, asyncH(async (req, res) => {
  await Outbox.updateOne({ _id: req.params.id }, { status: req.body.status === 'sent' ? 'sent' : 'failed', error: req.body.error, sentAt: new Date() });
  res.json({ ok: true });
}));

// ---------- Status (for the Settings > Integrations screen) ----------
r.get('/status', auth, asyncH(async (req, res) => {
  const [waha, counts] = await Promise.all([
    wahaStatus(),
    Outbox.aggregate([{ $match: { schoolId: req.schoolId } }, { $group: { _id: '$status', n: { $sum: 1 } } }]),
  ]);
  res.json({
    ai: { enabled: aiEnabled(), provider: aiProvider(), model: aiModel() },
    waha, chatwoot: { configured: chatwootEnabled(), url: process.env.CHATWOOT_URL || null },
    n8n: { configured: Boolean(process.env.N8N_NOTIFY_WEBHOOK), webhook: process.env.N8N_NOTIFY_WEBHOOK || null },
    outbox: Object.fromEntries(counts.map((c) => [c._id, c.n])),
  });
}));

// ---------- Public online admission form ----------
const publicLimiter = rateLimit({ windowMs: 60 * 60 * 1000, limit: 20 });
export const publicRouter = Router();

publicRouter.get('/school/:slug', asyncH(async (req, res) => {
  const s = await School.findOne({ slug: req.params.slug }).lean();
  if (!s) return res.status(404).json({ error: 'School not found' });
  res.json({ name: s.name, city: s.city, phone: s.phone, address: s.address, logoUrl: s.logoUrl });
}));

publicRouter.post('/admission/:slug', publicLimiter, asyncH(async (req, res) => {
  const s = await School.findOne({ slug: req.params.slug }).lean();
  if (!s) return res.status(404).json({ error: 'School not found' });
  const { studentName, guardianName, phone, cnic, classApplied, dob, gender, previousSchool, message } = req.body;
  if (!studentName || !guardianName || !phone) return res.status(400).json({ error: 'Student name, guardian name and phone are required' });
  const inq = await Inquiry.create({ schoolId: s._id, studentName, guardianName, phone, cnic, classApplied, dob, gender, previousSchool, message: String(message || '').slice(0, 1000), source: 'website' });
  if (s.ownerPhone) await notify(s._id, { to: s.ownerPhone, kind: 'admission', body: `New online admission inquiry: ${studentName} for ${classApplied || 'N/A'}. Guardian ${guardianName}, ${phone}.` });
  res.status(201).json({ ok: true, id: inq._id });
}));

export default r;

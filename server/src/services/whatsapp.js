import axios from 'axios';
import { Outbox } from '../models/index.js';
import { normalizePhone } from '../utils/helpers.js';

// WAHA (WhatsApp HTTP API, https://waha.devlike.pro) client.
function waha() {
  const headers = process.env.WAHA_API_KEY ? { 'X-Api-Key': process.env.WAHA_API_KEY } : {};
  return axios.create({ baseURL: process.env.WAHA_URL, headers, timeout: 15000 });
}

export const chatIdFor = (phone) => `${normalizePhone(phone)}@c.us`;
export const phoneFromChatId = (chatId) => String(chatId || '').split('@')[0];
export async function resolvePhoneFromLid(lid) {
  if (!process.env.WAHA_URL || !lid) return null;
  try {
    const session = process.env.WAHA_SESSION || 'default';
    const { data } = await waha().get('/api/' + encodeURIComponent(session) + '/lids/' + encodeURIComponent(String(lid).replace(/@lid$/, '')));
    return data?.pn ? phoneFromChatId(data.pn) : null;
  } catch {
    return null;
  }
}

export async function wahaSendText(phone, text) {
  if (!process.env.WAHA_URL) throw new Error('WAHA_URL not configured');
  const session = process.env.WAHA_SESSION || 'default';
  const { data } = await waha().post('/api/sendText', { session, chatId: chatIdFor(phone), text });
  return data;
}

export async function wahaStatus() {
  if (!process.env.WAHA_URL) return { configured: false };
  try {
    const { data } = await waha().get(`/api/sessions/${process.env.WAHA_SESSION || 'default'}`);
    return { configured: true, status: data.status, me: data.me };
  } catch (e) {
    return { configured: true, status: 'UNREACHABLE', error: e.message };
  }
}

/**
 * Queue a message. Delivery order:
 *  1. If N8N_NOTIFY_WEBHOOK is set, hand it to n8n (it retries, throttles and sends through WAHA).
 *  2. Else if WAHA_URL is set, send directly.
 *  3. Else keep it in the outbox as "logged" so nothing is lost and it shows in the UI.
 */
export async function notify(schoolId, { to, body, kind, meta, channel = 'whatsapp' }) {
  const phone = normalizePhone(to);
  const msg = await Outbox.create({ schoolId, channel, to: phone, body, kind, meta });
  if (!phone) {
    msg.status = 'failed'; msg.error = 'No phone number';
    await msg.save();
    return msg;
  }
  try {
    if (process.env.N8N_NOTIFY_WEBHOOK) {
      await axios.post(process.env.N8N_NOTIFY_WEBHOOK, {
        id: msg._id, schoolId, channel, to: phone, chatId: chatIdFor(phone), body, kind, meta,
      }, { timeout: 8000 });
      msg.status = 'queued'; // n8n reports back via /api/integrations/outbox/:id/status
    } else if (process.env.WAHA_URL && channel === 'whatsapp') {
      await wahaSendText(phone, body);
      msg.status = 'sent';
    } else {
      msg.status = 'logged';
    }
    msg.sentAt = new Date();
  } catch (e) {
    msg.status = 'failed';
    msg.error = e.message;
  }
  await msg.save();
  return msg;
}

// Retry failed messages (called by cron and by n8n).
export async function retryFailed(limit = 50) {
  const failed = await Outbox.find({ status: 'failed', to: { $ne: '' } }).sort({ createdAt: 1 }).limit(limit);
  let ok = 0;
  for (const m of failed) {
    try {
      await wahaSendText(m.to, m.body);
      m.status = 'sent'; m.sentAt = new Date(); m.error = undefined; ok += 1;
    } catch (e) {
      m.error = e.message;
    }
    await m.save();
  }
  return { tried: failed.length, sent: ok };
}

import axios from 'axios';

// Chatwoot Agent Bot API: the bot replies inside a conversation, or hands it to a human.
function cw() {
  return axios.create({
    baseURL: `${process.env.CHATWOOT_URL}/api/v1/accounts/${process.env.CHATWOOT_ACCOUNT_ID}`,
    headers: { api_access_token: process.env.CHATWOOT_BOT_TOKEN },
    timeout: 15000,
  });
}

export const chatwootEnabled = () => Boolean(process.env.CHATWOOT_URL && process.env.CHATWOOT_BOT_TOKEN);

export async function replyInConversation(conversationId, content) {
  return cw().post(`/conversations/${conversationId}/messages`, { content, message_type: 'outgoing', private: false });
}

export async function privateNote(conversationId, content) {
  return cw().post(`/conversations/${conversationId}/messages`, { content, message_type: 'outgoing', private: true });
}

// Moving the conversation to "open" takes it away from the bot and puts it in the human agents' queue.
export async function handoffToHuman(conversationId) {
  return cw().post(`/conversations/${conversationId}/toggle_status`, { status: 'open' });
}

export async function addLabels(conversationId, labels) {
  return cw().post(`/conversations/${conversationId}/labels`, { labels });
}

/**
 * Download a message attachment (e.g. a WhatsApp voice note). Chatwoot builds data_url from its public URL
 * (http://localhost:3001), which the api container cannot reach, so the path is re-based onto CHATWOOT_URL.
 */
export async function downloadAttachment(dataUrl, maxBytes = 15 * 1024 * 1024) {
  const u = new URL(dataUrl, process.env.CHATWOOT_URL);
  const url = `${String(process.env.CHATWOOT_URL).replace(/\/$/, '')}${u.pathname}${u.search}`;
  const res = await axios.get(url, { responseType: 'arraybuffer', timeout: 30000, maxContentLength: maxBytes, maxRedirects: 5 });
  const mimeType = String(res.headers['content-type'] || 'audio/ogg');
  if (/^(text|application\/json)/i.test(mimeType)) throw new Error(`attachment download returned ${mimeType}, not a file`);
  return { buffer: Buffer.from(res.data), mimeType };
}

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

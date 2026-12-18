// Store every phone as international digits (923001234567) so WhatsApp lookups match.
export function normalizePhone(p) {
  if (!p) return p === '' ? '' : p;
  let d = String(p).replace(/\D/g, '');
  if (d.startsWith('0092')) d = d.slice(2);
  if (d.startsWith('0')) d = `92${d.slice(1)}`;
  if (d.length === 10 && d.startsWith('3')) d = `92${d}`;
  return d;
}

export const phoneField = { type: String, set: normalizePhone };

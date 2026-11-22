const folders = { inbox: 'INBOX', spam: 'SPAM', sent: 'SENT', drafts: 'DRAFT', trash: 'TRASH', starred: 'STARRED', all: null };
const decode = data => Buffer.from(String(data || ''), 'base64url').toString('utf8');
export function gmailContent(part) {
  const result = { text: '', html: '' };
  function visit(node) {
    if (!node || node.filename || /attachment/i.test((node.headers || []).find(h => h.name.toLowerCase() === 'content-disposition')?.value || '')) return;
    if (node.body?.data) {
      if (node.mimeType === 'text/plain' && !result.text) result.text = decode(node.body.data).slice(0, 500000);
      if (node.mimeType === 'text/html' && !result.html) result.html = decode(node.body.data).slice(0, 500000);
    }
    (node.parts || []).forEach(visit);
  }
  visit(part);
  return result;
}
export function gmailListParameters({ query = '', maxResults = 30, folder = 'inbox', start = '', end = '', pageToken = '' } = {}) {
  if (!Object.hasOwn(folders, folder)) throw Object.assign(new Error('Pasta de e-mail inválida.'), { statusCode: 400 });
  const validDate = value => { if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false; const date = new Date(`${value}T00:00:00Z`); return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value; };
  if ((start && !validDate(start)) || (end && !validDate(end)) || (start && end && start > end)) throw Object.assign(new Error('Informe um período de datas válido.'), { statusCode: 400 });
  const params = new URLSearchParams({ maxResults: String(Math.max(1, Math.min(50, Number(maxResults) || 30))) });
  if (folders[folder]) params.set('labelIds', folders[folder]);
  if (['spam', 'trash'].includes(folder)) params.set('includeSpamTrash', 'true');
  // Gmail interprets date-only searches in Pacific time. Unix boundaries keep
  // the CRM's São Paulo days, with the selected end day included in full.
  const terms = [String(query).slice(0, 500)];
  if (start) terms.push(`after:${Date.parse(`${start}T00:00:00-03:00`)/1000}`);
  if (end) terms.push(`before:${Date.parse(`${end}T00:00:00-03:00`)/1000+86400}`);
  if (terms.join(' ').trim()) params.set('q', terms.join(' ').trim());
  if (pageToken) params.set('pageToken', String(pageToken).slice(0, 2000));
  return params;
}

// SQLite CURRENT_TIMESTAMP is UTC, although its string omits the time zone.
export function dateFromUtc(value) {
  if(value instanceof Date)return value;
  const text=String(value||'').trim();
  const utc=/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}(?:\.\d+)?$/.test(text)?`${text.replace(' ','T')}Z`:value;
  return new Date(utc);
}

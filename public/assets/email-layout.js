export function emailPaneShare(value) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.max(25, Math.min(65, number)) : 38;
}

export function emailPaneMode(mode, hasMessage) {
  return ['split', 'list', 'reader'].includes(mode) && (mode !== 'reader' || hasMessage) ? mode : 'list';
}

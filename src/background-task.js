// A Vercel expõe o contexto por requisição aos seus helpers de runtime.
// Registrar a Promise mantém a Function viva depois que o webhook responde.
// Não usamos uma dependência npm adicional no caminho crítico do atendimento.
export function registerBackgroundTask(task) {
  const context = globalThis[Symbol.for('@vercel/request-context')]?.get?.();
  if (typeof context?.waitUntil !== 'function') return false;
  context.waitUntil(Promise.resolve().then(task));
  return true;
}

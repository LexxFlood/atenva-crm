// Never cache an identity. Only share the current recovery attempt.
export function singleFlight(operation) {
  let pending;
  return (...args) => pending ||= Promise.resolve().then(() => operation(...args)).finally(() => { pending = null; });
}

export function transientSessionError(error) {
  if (error?.retryable === false || error?.code === 'DATA_SERVICE_RESTRICTED') return false;
  return error?.name === 'TypeError' || error?.name === 'AbortError'
    || [408, 425, 429].includes(error?.status) || error?.status >= 500;
}

export async function recoverSession(request, {
  timeouts = [12_000, 25_000, 45_000],
  sleep = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds)),
  onRetry = () => {}
} = {}) {
  for (let attempt = 0; attempt < timeouts.length; attempt++) {
    try {
      const session = await request(timeouts[attempt]);
      if (!session?.user?.id || !session.csrfToken) {
        throw Object.assign(new Error('A conexão retornou uma resposta incompleta. Tentando novamente.'), { status: 502 });
      }
      return session;
    } catch (error) {
      if (!transientSessionError(error) || attempt === timeouts.length - 1) throw error;
      onRetry(attempt + 1);
      await sleep(Math.min(300_000, Math.max(600 * (attempt + 1), Number(error.retryAfterMs) || 0)));
    }
  }
}


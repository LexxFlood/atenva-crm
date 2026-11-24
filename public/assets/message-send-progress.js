export async function readMessageSendProgress(body, onProviderAccepted) {
  const incomplete = () => Object.assign(new Error('A conexão foi interrompida antes de confirmar o histórico.'), { status: 502 });
  if (!body) throw incomplete();
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let accepted = false;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) throw incomplete();
      buffer += decoder.decode(value, { stream: true });
      let newline;
      while ((newline = buffer.indexOf('\n')) !== -1) {
        const event = JSON.parse(buffer.slice(0, newline));
        buffer = buffer.slice(newline + 1);
        if (event.type === 'provider_accepted' && !accepted) {
          accepted = true;
          onProviderAccepted();
        }
        if (event.type === 'result' && Number.isInteger(event.status) && event.payload) {
          return { status: event.status, payload: event.payload };
        }
      }
    }
  } finally {
    void reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

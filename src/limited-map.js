export async function mapLimited(items, limit, work) {
  const output = new Array(items.length);
  let next = 0;
  let failure;
  await Promise.all(Array.from({length: Math.min(items.length, Math.max(1, limit))}, async () => {
    while (next < items.length && !failure) {
      const index = next++;
      try { output[index] = await work(items[index], index); }
      catch (error) { failure = error; }
    }
  }));
  if (failure) throw failure;
  return output;
}

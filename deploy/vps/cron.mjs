import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export async function runCronTask(task, { env = process.env, fetchImpl = fetch } = {}) {
  if (!['scheduled-messages', 'google-ads'].includes(task)) throw new Error('Agendamento desconhecido.');
  if (!env.CRON_SECRET?.trim()) throw new Error('Transfira o CRON_SECRET existente antes de habilitar os agendamentos.');
  const port = Number(env.PORT || 3210);
  if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('Porta local inválida.');
  const response = await fetchImpl(`http://127.0.0.1:${port}/api/cron/${task}`, {
    headers: { authorization: `Bearer ${env.CRON_SECRET}` },
    redirect: 'error', signal: AbortSignal.timeout(120_000)
  });
  if (!response.ok) throw new Error(`O agendamento ${task} retornou HTTP ${response.status}.`);
  // Do not log response bodies: provider errors can include account information.
  await response.arrayBuffer();
  return { task, status: response.status };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try { console.log(JSON.stringify(await runCronTask(process.argv[2]))); }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}

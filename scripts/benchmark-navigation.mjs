import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';

if (process.argv.includes('--browser')) {
  await import('./benchmark-navigation-browser.mjs');
  process.exit(0);
}

// Disposable synthetic data only. Never open the production snapshot.
const root = mkdtempSync(join(tmpdir(), 'atenva-navigation-benchmark-'));
process.env.DATABASE_PATH = join(root, 'fixture.sqlite');
for (const key of ['ORACLE_SNAPSHOT_URL','ORACLE_SNAPSHOT_KEY','SUPABASE_SNAPSHOT_URL','SUPABASE_ANON_KEY','SNAPSHOT_SYNC_KEY']) delete process.env[key];
process.env.WHATSAPP_SIMULATE = 'true';
const { db, run, closeDatabase } = await import('../src/db.js');
const { seed } = await import('../src/seed.js');
const { routeApi } = await import('../src/api.js');
const { renderCalendar } = await import('../public/calendar.js');
seed();
try {
  db.exec('BEGIN');
  for (let contact = 0; contact < 180; contact++) {
    const id = Number(run('INSERT INTO contacts(company_id,name,phone) VALUES (1,?,?)', [`Synthetic ${contact}`,`+5500000${String(contact).padStart(6,'0')}`]).lastInsertRowid);
    const conversation = Number(run("INSERT INTO conversations(contact_id,status,mode,priority,last_message_at) VALUES (?,'open','human','normal','2026-11-08T12:00:00Z')", [id]).lastInsertRowid);
    for (let message = 0; message < 30; message++) run('INSERT INTO messages(conversation_id,direction,sender_type,content,created_at) VALUES (?,?,?,?,?)',
      [conversation,message % 2 ? 'outbound' : 'inbound','contact',message===29?'Preview '.repeat(1500):'Synthetic benchmark '.repeat(16),`2026-10-${String(10+message%20).padStart(2,'0')}T12:${String(message).padStart(2,'0')}:00Z`]);
  }
  db.exec('COMMIT');
  const context = { user: { id:1, role:'admin', companyRole:'owner', companyId:1, isMaster:true } };
  const times = []; let payload;
  for (let sample = 0; sample < 18; sample++) {
    const start = performance.now();
    payload = await routeApi({method:'GET'},null,new URL('http://fixture/api/dashboard?start=2026-10-10&end=2026-11-08'),{},context);
    if (sample>=3) times.push(performance.now()-start);
  }
  times.sort((a,b)=>a-b);
  const listStart = performance.now();
  const inbox = await routeApi({method:'GET'},null,new URL('http://fixture/api/conversations'),{},context);
  const listDuration = performance.now()-listStart;
  const detailStart = performance.now();
  const detail = await routeApi({method:'GET'},null,new URL(`http://fixture/api/conversations/${inbox.at(-1).id}`),{},context);
  const detailDuration = performance.now()-detailStart;
  const calendarTasks = Array.from({length:700},(_,i)=>({id:i,title:'Synthetic event',status:'pending',
    due_at:`2026-11-${String(1+i%28).padStart(2,'0')}T${String(8+i%10).padStart(2,'0')}:00:00-03:00`,
    end_at:`2026-11-${String(1+i%28).padStart(2,'0')}T${String(9+i%10).padStart(2,'0')}:00:00-03:00` }));
  const calendarTimes=[];
  for(let i=0;i<30;i++){
    const start=performance.now();renderCalendar(calendarTasks,new Date(2026,10,8),'week');
    if(i>=5)calendarTimes.push(performance.now()-start);
  }
  calendarTimes.sort((a,b)=>a-b);
  console.log(JSON.stringify({ fixture:'180 additional conversations, 5400 messages; synthetic',
    dashboard_p50_ms:Number(times[7].toFixed(2)), dashboard_p95_ms:Number(times[14].toFixed(2)),
    dashboard_bytes:Buffer.byteLength(JSON.stringify(payload)),
    inbox_bytes:Buffer.byteLength(JSON.stringify(inbox)), inbox_ms:Number(listDuration.toFixed(2)),
    conversation_detail_ms:Number(detailDuration.toFixed(2)), detail_messages:detail.messages.length,
    week_render_p50_ms:Number(calendarTimes[12].toFixed(2)),
    conversations:payload.conversations.map(c=>c.id),
    inbound:payload.trend.reduce((sum,day)=>sum+day.inbound,0),
    outbound:payload.trend.reduce((sum,day)=>sum+day.outbound,0) }));
} finally { closeDatabase(); rmSync(root,{recursive:true,force:true}); }

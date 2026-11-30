import {createHash} from 'node:crypto';
const pipelineUuidSql="lower(hex(randomblob(4)))||'-'||lower(hex(randomblob(2)))||'-4'||substr(lower(hex(randomblob(2))),2)||'-'||substr('89ab',abs(random()%4)+1,1)||substr(lower(hex(randomblob(2))),2)||'-'||lower(hex(randomblob(6)))";
const legacyUuid=pipeline=>{const hash=createHash('sha256').update(JSON.stringify([pipeline.company_id,pipeline.id,pipeline.created_at,'pipeline-initial:v1'])).digest('hex');return `${hash.slice(0,8)}-${hash.slice(8,12)}-8${hash.slice(13,16)}-8${hash.slice(17,20)}-${hash.slice(20,32)}`;};

// This migration deliberately knows only the pipelines table. It can run
// before default-funnel cloning and against an imported snapshot unchanged.
export function applyPipelineDeletionSchema(database){
 const columns=new Set(database.prepare('PRAGMA table_info(pipelines)').all().map(column=>column.name));
 if(!columns.size)return false;
 let changed=false;database.exec('SAVEPOINT pipeline_deletion_schema');
 try{
  for(const [name,type]of [['archived_at','TEXT'],['archived_by','INTEGER'],['workflow_uuid','TEXT']])if(!columns.has(name)){database.exec(`ALTER TABLE pipelines ADD COLUMN ${name} ${type}`);changed=true;}
  const legacy=database.prepare("SELECT id,company_id,created_at FROM pipelines WHERE workflow_uuid IS NULL OR workflow_uuid=''").all(),fill=database.prepare("UPDATE pipelines SET workflow_uuid=? WHERE id=? AND(workflow_uuid IS NULL OR workflow_uuid='')");
  for(const pipeline of legacy){fill.run(legacyUuid(pipeline),pipeline.id);changed=true;}
  database.exec(`CREATE UNIQUE INDEX IF NOT EXISTS idx_pipeline_workflow_uuid ON pipelines(workflow_uuid);
   CREATE INDEX IF NOT EXISTS idx_pipeline_active_company ON pipelines(company_id,archived_at,is_default,id);
   CREATE TRIGGER IF NOT EXISTS pipeline_workflow_uuid_insert AFTER INSERT ON pipelines WHEN NEW.workflow_uuid IS NULL OR NEW.workflow_uuid=''
   BEGIN UPDATE pipelines SET workflow_uuid=${pipelineUuidSql} WHERE id=NEW.id; END;`);
  database.exec('RELEASE SAVEPOINT pipeline_deletion_schema');return changed;
 }catch(error){database.exec('ROLLBACK TO SAVEPOINT pipeline_deletion_schema; RELEASE SAVEPOINT pipeline_deletion_schema');throw error;}
}

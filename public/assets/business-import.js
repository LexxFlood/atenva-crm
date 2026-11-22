import {openRecordImport} from './record-import-ui.js';
export async function openBusinessImport({api,isCurrent=()=>true,onComplete=()=>{},showToast=()=>{}}){const [pipelines,stages]=await Promise.all([api('/api/pipelines'),api('/api/pipeline-stages')]);if(!isCurrent())return;return openRecordImport({kind:'businesses',api,isCurrent,onComplete,showToast,pipelines,stages});}

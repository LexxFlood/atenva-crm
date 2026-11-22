import {reportPresetRange} from './report-periods.js';
export function pipelinePeriod(preset,now=new Date()){return reportPresetRange(preset,now);}

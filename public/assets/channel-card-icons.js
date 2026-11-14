import {metricSymbol} from './meta-report-controls.js';
const labels={'Investimento':'spend','Alcance':'reach','Impressões':'impressions','Cliques':'clicks','Conversões':'results','Conversões Google':'results','CTR':'ctr','Custo por conversão':'cost_per_purchase','Campanhas':'campaigns'};
const escape=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fallback=()=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></svg>';
export function channelMetricHeading(label,key,icon=fallback){return `<span class="channel-card-symbol" aria-hidden="true">${icon(metricSymbol(key||labels[label]||'chart'))}</span><span class="channel-card-label">${escape(label)}</span>`;}

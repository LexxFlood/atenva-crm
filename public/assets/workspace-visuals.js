const symbols={
 'Taxa de ganho':'trend','Gráfico do funil':'pipeline',Lead:'users',MQL:'tag',SQL:'check',Cliente:'building',
 'Motivos de perda':'search','Retomada x remarketing':'refresh','Receita ganha':'money','Ticket médio':'tag','Carteira em aberto':'money','Conversão de encerrados':'trend',
 'Negócios iniciados':'plus','Receita ganha por mês':'chart','Previsão de fechamento':'calendar','Desempenho por responsável':'users','Gargalos por etapa':'sliders','Oportunidades por origem':'pipeline','Atividades e ciclo de venda':'check','Atenção ao atendimento':'message'
};
export function decorateInsights(root,icon){
 root.querySelectorAll('.insights-size-block').forEach(block=>{
  let heading=block.querySelector('.panel-header h3')||block.querySelector(':scope > span')||block.querySelector('.funnel-win-rate > div > span');
  const name=block.dataset.insightName||block.querySelector('.insights-size-controls>span')?.textContent.split(' · ')[0]||heading?.textContent.trim();
  block.dataset.insightTone='green';
  if(block.classList.contains('funnel-win-rate'))heading=block.querySelector(':scope > div:not(.insights-size-controls) > span');
  if(block.classList.contains('insights-chart-panel')){heading=block.querySelector('.insight-chart-title');if(!heading){heading=document.createElement('h3');heading.className='insight-chart-title';heading.textContent='Gráfico do funil';block.querySelector('.dynamic-funnel').before(heading);}}
  if(!heading)return;
  heading.querySelector('.insight-emoji')?.remove();
  if(heading.querySelector('.insight-symbol'))return;
  const badge=document.createElement('span');badge.className='insight-symbol';badge.setAttribute('aria-hidden','true');badge.innerHTML=icon(symbols[name]||'chart');heading.prepend(badge);
 });
}
export function companyAvatar(company,escape){
 const name=String(company.name||'');const fallback=name.split(/\s+/).filter(Boolean).slice(0,2).map(v=>v[0]).join('').toUpperCase();
 const url=String(company.logo_url||'');
 const safe=/^https:\/\//i.test(url)||/^data:image\/(png|jpeg|webp);base64,/i.test(url);
 return `<span class="company-avatar-fallback">${escape(fallback)}</span>${safe?`<img class="company-avatar-photo" src="${escape(url)}" alt="" loading="lazy" decoding="async">`:''}`;
}
export function bindCompanyAvatarFallbacks(root){root.querySelectorAll('.company-avatar-photo').forEach(img=>{const loaded=()=>img.previousElementSibling.hidden=true;img.addEventListener('load',loaded);img.addEventListener('error',()=>{img.hidden=true;img.previousElementSibling.hidden=false;});if(img.complete&&img.naturalWidth)loaded();});}

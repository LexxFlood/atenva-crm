const badges={
 'Taxa de ganho':['🎯','green'],'Gráfico do funil':['🔻','green'],Lead:['🌱','slate'],MQL:['📣','gold'],SQL:['🤝','blue'],Cliente:['🏆','green'],
 'Motivos de perda':['🔎','rose'],'Retomada x remarketing':['🔄','violet'],'Receita ganha':['💰','green'],'Ticket médio':['🎟️','gold'],'Carteira em aberto':['💼','blue'],'Conversão de encerrados':['🎯','violet'],
 'Negócios iniciados':['🚀','blue'],'Receita ganha por mês':['📈','green'],'Previsão de fechamento':['🗓️','violet'],'Desempenho por responsável':['👥','blue'],'Gargalos por etapa':['🚦','gold'],'Oportunidades por origem':['🧭','violet'],'Atividades e ciclo de venda':['✅','green'],'Atenção ao atendimento':['💬','rose']
};
export function decorateInsights(root){
 root.querySelectorAll('.insights-size-block').forEach(block=>{
  let heading=block.querySelector('.panel-header h3')||block.querySelector(':scope > span')||block.querySelector('.funnel-win-rate > div > span');
  const name=block.dataset.insightName||block.querySelector('.insights-size-controls>span')?.textContent.split(' · ')[0]||heading?.textContent.trim();
  const [emoji,tone]=badges[name]||['📊','slate'];block.dataset.insightTone=tone;
  if(block.classList.contains('funnel-win-rate'))heading=block.querySelector(':scope > div:not(.insights-size-controls) > span');
  if(block.classList.contains('insights-chart-panel')){heading=document.createElement('h3');heading.className='insight-chart-title';heading.textContent='Gráfico do funil';block.querySelector('.dynamic-funnel').before(heading);}
  if(!heading||heading.querySelector('.insight-emoji'))return;
  const badge=document.createElement('span');badge.className='insight-emoji';badge.setAttribute('aria-hidden','true');badge.textContent=emoji;heading.prepend(badge);
 });
}
export function companyAvatar(company,escape){
 const name=String(company.name||'');const fallback=name.split(/\s+/).filter(Boolean).slice(0,2).map(v=>v[0]).join('').toUpperCase();
 const url=String(company.logo_url||'');
 const safe=/^https:\/\//i.test(url)||/^data:image\/(png|jpeg|webp);base64,/i.test(url);
 return `<span class="company-avatar-fallback">${escape(fallback)}</span>${safe?`<img class="company-avatar-photo" src="${escape(url)}" alt="" loading="lazy" decoding="async">`:''}`;
}
export function bindCompanyAvatarFallbacks(root){root.querySelectorAll('.company-avatar-photo').forEach(img=>{const loaded=()=>img.previousElementSibling.hidden=true;img.addEventListener('load',loaded);img.addEventListener('error',()=>{img.hidden=true;img.previousElementSibling.hidden=false;});if(img.complete&&img.naturalWidth)loaded();});}

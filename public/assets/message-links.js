const escape=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
export function linkifyMessageText(value){
 const text=String(value??'');let output='',cursor=0;
 const pattern=/\b(?:https?:\/\/|www\.)[^\s<>"']+/giu;
 for(const match of text.matchAll(pattern)){
  let label=match[0];
  while(/[.,!?;:»”’]$/.test(label))label=label.slice(0,-1);
  for(const [opening,closing] of [['(',')'],['[',']'],['{','}']])while(label.endsWith(closing)&&label.split(closing).length>label.split(opening).length)label=label.slice(0,-1);
  let url;try{url=new URL(/^www\./i.test(label)?`https://${label}`:label);}catch{continue;}
  if(!['http:','https:'].includes(url.protocol)||!url.hostname)continue;
  output+=escape(text.slice(cursor,match.index))+`<a class="message-link" href="${escape(url.href)}" target="_blank" rel="noopener noreferrer">${escape(label)}</a>`;
  cursor=match.index+label.length;
 }
 return output+escape(text.slice(cursor));
}

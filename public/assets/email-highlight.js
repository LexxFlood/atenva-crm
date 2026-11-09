const fold = value => String(value).normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();

export function emailSearchTerms(query) {
  const terms=[];
  for(let token of String(query||'').slice(0,500).match(/-?(?:[\w-]+:)?(?:"[^"]*"|[^\s]+)/g)||[]) {
    if(token.startsWith('-')||['OR','AND'].includes(token))continue;
    const operator=token.match(/^([\w-]+):(.*)$/);
    if(operator){if(!['from','to','cc','bcc','subject'].includes(operator[1].toLowerCase()))continue;token=operator[2];}
    token=token.replace(/^["{(]+|["})]+$/g,'').trim();
    const term=fold(token).slice(0,100);
    if(term&&!terms.includes(term))terms.push(term);
    if(terms.length===20)break;
  }
  return terms;
}

export function emailMatchRanges(text,terms) {
  text=String(text||'');
  if(!text||!terms.length)return [];
  let normalized='',offset=0;const starts=[],ends=[];
  for(const char of text){
    const part=fold(char),end=offset+char.length;
    if(!part&&ends.length)ends[ends.length-1]=end;
    for(let i=0;i<part.length;i++){starts.push(offset);ends.push(end);}
    normalized+=part;offset=end;
  }
  const matches=[];
  for(const term of terms){
    if(!term)continue;
    for(let at=normalized.indexOf(term);at!==-1;at=normalized.indexOf(term,at+term.length))matches.push([starts[at],ends[at+term.length-1]]);
  }
  matches.sort((a,b)=>a[0]-b[0]||b[1]-a[1]);
  const merged=[];
  for(const range of matches){const last=merged.at(-1);if(last&&range[0]<=last[1])last[1]=Math.max(last[1],range[1]);else merged.push(range);}
  return merged;
}

export function emailHighlight(text,query,escapeHtml) {
  text=String(text||'');let cursor=0,result='';
  for(const [start,end] of emailMatchRanges(text,emailSearchTerms(query))){result+=escapeHtml(text.slice(cursor,start))+`<mark class="email-search-match">${escapeHtml(text.slice(start,end))}</mark>`;cursor=end;}
  return result+escapeHtml(text.slice(cursor));
}

// Mark text nodes only: sender URLs, styles and HTML attributes are never rewritten.
export function markEmailDocument(root,query) {
  const terms=emailSearchTerms(query);if(!terms.length)return;
  const doc=root.ownerDocument,walker=doc.createTreeWalker(root,4),nodes=[];
  while(walker.nextNode())if(!walker.currentNode.parentElement?.closest('style,script,title,head,mark.email-search-match'))nodes.push(walker.currentNode);
  for(const node of nodes){
    const text=node.textContent,ranges=emailMatchRanges(text,terms);if(!ranges.length)continue;
    const fragment=doc.createDocumentFragment();let cursor=0;
    for(const [start,end] of ranges){fragment.append(doc.createTextNode(text.slice(cursor,start)));const mark=doc.createElement('mark');mark.className='email-search-match';mark.textContent=text.slice(start,end);fragment.append(mark);cursor=end;}
    fragment.append(doc.createTextNode(text.slice(cursor)));node.replaceWith(fragment);
  }
}

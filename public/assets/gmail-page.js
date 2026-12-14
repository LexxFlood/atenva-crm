export function gmailPageInfo(previousPages,visibleMessages) {
 const page=Number.isSafeInteger(previousPages)&&previousPages>=0?previousPages+1:1;
 const count=Number.isSafeInteger(visibleMessages)&&visibleMessages>=0?visibleMessages:0;
 return `Página ${page} · ${count} mensagem(ns) nesta página`;
}

export function gmailInboxPath({folder='inbox',q='',start='',end='',pageToken=''}={}) {
 return '/api/email/inbox?'+new URLSearchParams({folder,q,start,end,page_token:pageToken});
}

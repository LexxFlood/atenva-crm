// Run before CSS paints, using the existing CSP instead of blocked inline code.
if (window.location.protocol === 'file:') window.location.replace('http://localhost:3210/');
try {
  document.documentElement.dataset.theme = localStorage.getItem('atenva-theme') || 'light';
} catch {
  document.documentElement.dataset.theme = 'light';
}

// A second favicon URL makes browsers fetch both formats. Load the original
// PNG only if the default WebP fails; custom company logos stay untouched.
window.addEventListener('error', event => {
  const image=event.target;
  if(image?.tagName!=='IMG'||!image.classList?.contains('brand-mark-image'))return;
  const icon=document.querySelector('link[data-default-brand]');
  const preferred=icon?.getAttribute('data-default-brand'),fallback=icon?.getAttribute('data-fallback-href');
  if(!preferred||!fallback||image.getAttribute('src')!==preferred)return;
  document.querySelectorAll('.brand-mark-image').forEach(item=>{if(item.getAttribute('src')===preferred)item.src=fallback;});
  icon.setAttribute('type','image/png');icon.setAttribute('href',fallback);
}, true);

// Start only the first session read while the application bundle downloads.
// The application remains responsible for parsing and accepting the response.
(() => {
  try {
    const location=window.location,route=location.pathname+location.search;
    if (/^\/(?:gestao|gest%c3%a3o|atenva-gestao)(?:\/[a-z0-9-]+)?\/?$/i.test(location.pathname)) {
      document.documentElement.dataset.atenvaManagement = 'true';
      return;
    }
    if(!['http:','https:'].includes(location.protocol)||new URLSearchParams(location.search).has('invite')||/^\/(?:f\/[a-f0-9-]{36}|aprovar\/[A-Za-z0-9_-]{43})\/?$/.test(location.pathname))return;
    const key=Symbol.for('atenva.initial-auth.v1');
    window[key]?.dispose?.();
    const controller=new AbortController(),started=Date.now();
    const entry={version:1,nonce:crypto.randomUUID(),origin:location.origin,route,started,deadline:started+12000,controller,claimed:false};
    const pagehide=()=>entry.dispose(true,'pagehide');
    const timer=setTimeout(()=>entry.dispose(true,'timeout'),12000);
    entry.dispose=(abort=true,reason='cancelled')=>{clearTimeout(timer);window.removeEventListener('pagehide',pagehide);if(window[key]===entry)delete window[key];if(abort&&!controller.signal.aborted){entry.cancelled=reason;controller.abort();}};
    window.addEventListener('pagehide',pagehide,{once:true});
    // Handle rejection immediately, even if the application never loads.
    entry.promise=fetch('/api/auth/me',{method:'GET',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json','X-Atenva-Company':''},signal:controller.signal}).then(response=>({response}),error=>({error}));
    window[key]=entry;
  } catch { /* The normal application session read remains available. */ }
})();

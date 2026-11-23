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

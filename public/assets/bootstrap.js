// Run before CSS paints, using the existing CSP instead of blocked inline code.
if (window.location.protocol === 'file:') window.location.replace('http://localhost:3210/');
try {
  document.documentElement.dataset.theme = localStorage.getItem('atenva-theme') || 'light';
} catch {
  document.documentElement.dataset.theme = 'light';
}

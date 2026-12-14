// Desktop hover is temporary: clicking a link or opening the company selector
// must never pin the rail open after the pointer leaves it.
export function bindSidebarHover({ sidebar, viewport, document, expand, collapse }) {
  const desktop = () => viewport.innerWidth > 820;
  const listeners = [];
  const listen = (target, name, handler) => {
    target.addEventListener(name, handler);
    listeners.push(() => target.removeEventListener(name, handler));
  };

  const openOnHover = event => {
    if (desktop() && event.pointerType !== 'touch') expand();
  };
  listen(sidebar, 'pointerenter', openOnHover);
  // A tab/window change may retain :hover without another pointerenter.
  listen(sidebar, 'pointermove', openOnHover);
  listen(sidebar, 'pointerleave', event => {
    if (desktop() && event.pointerType !== 'touch') collapse();
  });
  listen(sidebar, 'pointercancel', () => {
    if (desktop()) collapse();
  });
  // Pointer clicks also focus buttons. Only keyboard focus should open the rail
  // here, otherwise a focused button can leave it stuck after mouseleave.
  listen(sidebar, 'focusin', event => {
    if (desktop() && event.target.matches(':focus-visible')) expand();
  });
  listen(sidebar, 'focusout', event => {
    if (desktop() && !sidebar.contains(event.relatedTarget) && !sidebar.matches(':hover')) collapse();
  });
  listen(sidebar, 'keydown', event => {
    if (desktop() && event.key === 'Escape') {
      collapse();
      event.stopPropagation();
    }
  });
  // The pointer can leave the browser without dispatching pointerleave.
  listen(viewport, 'blur', () => { if (desktop()) collapse(); });
  listen(document, 'visibilitychange', () => {
    if (desktop() && document.visibilityState === 'hidden') collapse();
  });

  return () => listeners.forEach(remove => remove());
}

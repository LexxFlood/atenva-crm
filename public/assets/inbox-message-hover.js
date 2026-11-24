const boundLists = new WeakSet();
let cleanup = null;

export function closeInboxMessageHover() {
  cleanup?.();
  cleanup = null;
}

export function bindInboxMessageHover(list, loadFullMessage) {
  if (boundLists.has(list)) return;
  boundLists.add(list);

  function open(event) {
    const button = event.target.closest('[data-conversation]');
    if (!button || button.contains(event.relatedTarget) ||
        (event.type === 'pointerover' && event.pointerType === 'touch')) return;
    closeInboxMessageHover();
    const snippet = button.querySelector('[data-inbox-message-preview]');
    const text = snippet?.textContent?.trim();
    if (!text || (snippet.scrollWidth <= snippet.clientWidth && !snippet.dataset.inboxPreviewMessage)) return;

    const controller = new AbortController();
    const { signal } = controller;
    let tip, showTimer, hideTimer;
    let description;
    const observer = new MutationObserver(() => {
      if (!snippet.isConnected || snippet.textContent.trim() !== text ||
          snippet.dataset.inboxPreviewMessage !== messageId) closeInboxMessageHover();
    });
    const messageId = snippet.dataset.inboxPreviewMessage;
    cleanup = () => {
      clearTimeout(showTimer);
      clearTimeout(hideTimer);
      controller.abort();
      observer.disconnect();
      tip?.remove();
      if (description) button.setAttribute('aria-describedby', description);
      else if (tip) button.removeAttribute('aria-describedby');
    };
    const leave = event => {
      if (event.relatedTarget && (button.contains(event.relatedTarget) || tip?.contains(event.relatedTarget))) return;
      clearTimeout(hideTimer);
      hideTimer = setTimeout(closeInboxMessageHover, 150);
    };
    button.addEventListener('pointerleave', leave, { signal });
    button.addEventListener('focusout', leave, { signal });
    document.addEventListener('pointerdown', event => {
      if (!tip?.contains(event.target)) closeInboxMessageHover();
    }, { capture: true, signal });
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape') closeInboxMessageHover();
    }, { signal });
    document.addEventListener('scroll', event => {
      if (!tip?.contains(event.target)) closeInboxMessageHover();
    }, { capture: true, passive: true, signal });
    window.addEventListener('resize', closeInboxMessageHover, { signal });
    observer.observe(list, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['data-inbox-preview-message'] });

    function position() {
      const rect = snippet.getBoundingClientRect();
      const top = rect.bottom + 7 + tip.offsetHeight > window.innerHeight - 12
        ? Math.max(12, rect.top - tip.offsetHeight - 7) : rect.bottom + 7;
      tip.style.top = top + 'px';
      tip.style.left = Math.max(12, Math.min(rect.left, window.innerWidth - tip.offsetWidth - 12)) + 'px';
    }

    showTimer = setTimeout(async () => {
      if (!snippet.isConnected) return closeInboxMessageHover();
      tip = document.createElement('div');
      tip.id = 'inbox-message-hover';
      tip.className = 'inbox-message-hover';
      tip.setAttribute('role', 'tooltip');
      tip.textContent = text + (messageId ? '…' : '');
      description = button.getAttribute('aria-describedby');
      button.setAttribute('aria-describedby', [description,tip.id].filter(Boolean).join(' '));
      tip.addEventListener('pointerenter', () => clearTimeout(hideTimer), { signal });
      tip.addEventListener('pointerleave', leave, { signal });
      document.body.append(tip);
      position();
      if (!messageId) return;
      try {
        const full = await loadFullMessage(snippet,signal);
        if (!signal.aborted && snippet.isConnected && full) {
          tip.textContent = full;
          position();
        }
      } catch { /* Keep the available preview if the message changed. */ }
    }, 150);
  }

  list.addEventListener('pointerover', open);
  list.addEventListener('focusin', open);
}

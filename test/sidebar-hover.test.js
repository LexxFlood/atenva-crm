import test from 'node:test';
import assert from 'node:assert/strict';
import { bindSidebarHover } from '../public/assets/sidebar.js';

class Target extends EventTarget {
  hovered = false;
  contains(target) { return target?.inside === true; }
  matches(selector) { return selector === ':hover' && this.hovered; }
  fire(name, details = {}) {
    const event = new Event(name, { bubbles: true });
    Object.assign(event, details);
    this.dispatchEvent(event);
  }
}

function fixture(width = 1440) {
  const sidebar = new Target();
  const viewport = Object.assign(new Target(), { innerWidth: width });
  const document = Object.assign(new Target(), { visibilityState: 'visible' });
  const state = { expanded: false, profileOpen: false };
  const unbind = bindSidebarHover({
    sidebar, viewport, document,
    expand() { state.expanded = true; },
    collapse() { state.expanded = false; state.profileOpen = false; },
  });
  return { sidebar, viewport, document, state, unbind };
}

test('mouse entry and exit stay reversible across rapid crossings and a focused profile selector', () => {
  const { sidebar, state } = fixture();
  for (let i = 0; i < 20; i++) {
    sidebar.fire('pointerenter', { pointerType: 'mouse' });
    assert.equal(state.expanded, true);
    state.profileOpen = true;
    sidebar.fire('focusin'); // Clicking a button focuses it too.
    sidebar.fire('pointerleave', { pointerType: 'mouse' });
    assert.deepEqual(state, { expanded: false, profileOpen: false });
  }
});

test('keyboard focus opens the rail and Tab out or Escape closes it', () => {
  const { sidebar, state } = fixture();
  // DispatchEvent supplies the target, so give this target keyboard focus state.
  sidebar.matches = selector => selector === ':focus-visible';
  sidebar.fire('focusin');
  assert.equal(state.expanded, true);
  sidebar.fire('focusout', { relatedTarget: { inside: true } });
  assert.equal(state.expanded, true, 'Tab between sidebar items keeps labels visible');
  sidebar.fire('focusout', { relatedTarget: { inside: false } });
  assert.equal(state.expanded, false);
  sidebar.fire('focusin');
  sidebar.fire('keydown', { key: 'Escape' });
  assert.equal(state.expanded, false);
});

test('click focus does not reopen a collapsed rail after the pointer leaves', () => {
  const { sidebar, state } = fixture();
  sidebar.fire('pointerenter', { pointerType: 'mouse' });
  sidebar.fire('pointerleave', { pointerType: 'mouse' });
  sidebar.fire('focusin');
  assert.equal(state.expanded, false);
});

test('hover never controls the mobile drawer and touch does not emulate hover on a laptop', () => {
  for (const width of [390, 820, 821, 1440]) {
    const { sidebar, state } = fixture(width);
    sidebar.fire('pointerenter', { pointerType: 'touch' });
    assert.equal(state.expanded, false);
    state.expanded = true;
    sidebar.fire('pointerleave', { pointerType: 'touch' });
    assert.equal(state.expanded, true, 'A touch exit must not undo the explicit menu button');
    state.expanded = false;
    sidebar.fire('pointerenter', { pointerType: 'mouse' });
    assert.equal(state.expanded, width > 820);
    sidebar.fire('pointerleave', { pointerType: 'mouse' });
    assert.equal(state.expanded, false);
  }
});

test('switching tabs, leaving the browser and cancelled pointers release an open desktop menu', () => {
  const { sidebar, viewport, document, state } = fixture();
  sidebar.fire('pointerenter');
  viewport.fire('blur');
  assert.equal(state.expanded, false);
  sidebar.fire('pointerenter');
  document.fire('visibilitychange');
  assert.equal(state.expanded, true);
  document.visibilityState = 'hidden';
  document.fire('visibilitychange');
  assert.equal(state.expanded, false);
  sidebar.fire('pointerenter');
  sidebar.fire('pointercancel');
  assert.equal(state.expanded, false);
});

test('removing the bindings does not leave global hover handlers behind', () => {
  const { sidebar, unbind, state } = fixture();
  unbind();
  sidebar.fire('pointerenter');
  assert.equal(state.expanded, false);
});

test('mouse movement recovers hover after returning to a window without another entry event', () => {
  const { sidebar, viewport, state } = fixture();
  sidebar.fire('pointerenter', { pointerType: 'mouse' });
  viewport.fire('blur');
  assert.equal(state.expanded, false);
  sidebar.fire('pointermove', { pointerType: 'touch' });
  assert.equal(state.expanded, false);
  sidebar.fire('pointermove', { pointerType: 'mouse' });
  assert.equal(state.expanded, true);
  sidebar.fire('pointerleave', { pointerType: 'mouse' });
  assert.equal(state.expanded, false);
});

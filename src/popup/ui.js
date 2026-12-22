// Reusable popup UI components. Each returns a DOM node; no innerHTML anywhere.
import { el } from '../shared/dom.js';
import { icon } from '../shared/icons.js';

export { el, icon };

/** Toggle switch. */
export function Switch({ checked = false, disabled = false, label, onChange }) {
  const input = el('input', { type: 'checkbox', checked, disabled, attrs: { role: 'switch', 'aria-label': label }, on: { change: (e) => onChange(e.target.checked) } });
  return el('label', { class: 'switch', attrs: { title: label } }, [input, el('span', { class: 'switch-track' })]);
}

/** Square icon button with accessible label + tooltip. */
export function IconButton({ name, label, onClick, cls = '' }) {
  return el('button', { class: `icon-btn ${cls}`, type: 'button', attrs: { 'aria-label': label, title: label }, on: { click: onClick } }, icon(name, { size: 16 }));
}

/** Small colored pill. tone: neutral | accent | ok | warn | danger */
export const Badge = (text, tone = 'neutral') => el('span', { class: `badge badge-${tone}`, text });

/** Collapsible group (native <details> = keyboard accessible for free). */
export function Collapsible({ title, iconName, meta, open = true, onToggle, children }) {
  const d = el('details', { class: 'collapsible', open }, [
    el('summary', {}, [icon(iconName, { size: 15 }), el('span', { class: 'collapsible-title', text: title }), meta, icon('chevronDown', { size: 15, cls: 'chevron' })]),
    el('div', { class: 'collapsible-body' }, children),
  ]);
  d.addEventListener('toggle', () => onToggle?.(d.open));
  return d;
}

/** Segmented control (radio group). */
export function Segmented({ name, options, value, onChange }) {
  return el('div', { class: 'segmented', attrs: { role: 'radiogroup', 'aria-label': name } }, options.map((o) =>
    el('label', { class: 'segment', attrs: { title: o.desc } }, [
      el('input', { type: 'radio', name, value: o.id, checked: o.id === value, on: { change: () => onChange(o.id) } }),
      el('span', { text: o.label }),
    ])));
}

/** Labeled settings row. */
// Native <select>: options [{id, label}].
export function Select({ label, options, value, onChange }) {
  const s = el('select', { class: 'select', attrs: { 'aria-label': label, title: label }, on: { change: () => onChange(s.value) } },
    options.map((o) => el('option', { text: o.label, attrs: { value: o.id } })));
  s.value = value;
  return s;
}

export const Row = ({ title, desc, control }) =>
  el('div', { class: 'row' }, [el('div', { class: 'row-text' }, [el('div', { class: 'row-title', text: title }), desc && el('div', { class: 'row-desc', text: desc })]), control]);

/** Empty / info state. */
export const EmptyState = ({ iconName, title, text, action }) =>
  el('div', { class: 'empty' }, [icon(iconName, { size: 28 }), el('div', { class: 'empty-title', text: title }), text && el('div', { class: 'empty-text', text }), action]);

/**
 * Tabs. tabs: [{id, label, icon, render: () => Node}]. Returns {root, select(id), rerender()}.
 * Arrow keys move between tabs (WAI-ARIA tabs pattern).
 */
export function Tabs({ tabs, initial }) {
  let current = initial || tabs[0].id;
  const panel = el('div', { class: 'tab-panel', attrs: { role: 'tabpanel' } });
  const buttons = tabs.map((t) => el('button', {
    class: 'tab', type: 'button', attrs: { role: 'tab', 'data-id': t.id, title: t.label },
    on: { click: () => select(t.id), keydown: (e) => onKey(e) },
  }, [icon(t.icon, { size: 16 }), el('span', { text: t.label })]));
  const onKey = (e) => {
    const i = tabs.findIndex((t) => t.id === current);
    const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (d) { select(tabs[(i + d + tabs.length) % tabs.length].id); buttons.find((b) => b.dataset.id === current).focus(); }
  };
  function rerender() { panel.replaceChildren(tabs.find((t) => t.id === current).render()); }
  function select(id) {
    current = id;
    for (const b of buttons) {
      const on = b.dataset.id === id;
      b.setAttribute('aria-selected', String(on));
      b.tabIndex = on ? 0 : -1;
    }
    rerender();
  }
  const root = el('div', { class: 'tabs' }, [el('nav', { class: 'tab-list', attrs: { role: 'tablist' } }, buttons), panel]);
  select(current);
  return { root, select, rerender, get current() { return current; } };
}

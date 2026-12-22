// Tiny DOM builder. Never uses innerHTML: all text goes through textContent (XSS-safe).
export function el(tag, props = {}, children = []) {
  const node = document.createElement(tag);
  const { class: cls, text, attrs, on, style, ...rest } = props;
  if (cls) node.className = cls;
  if (text != null) node.textContent = String(text);
  if (style) Object.assign(node.style, style);
  for (const [k, v] of Object.entries(attrs || {})) if (v != null && v !== false) node.setAttribute(k, v === true ? '' : String(v));
  for (const [evt, fn] of Object.entries(on || {})) node.addEventListener(evt, fn);
  Object.assign(node, rest);
  for (const c of [].concat(children)) if (c != null && c !== false) node.append(c);
  return node;
}

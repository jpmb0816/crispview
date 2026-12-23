// Lucide icons (ISC license, lucide.dev). Static data only; built with createElementNS.
const P = (d) => ['path', { d }];
const C = (cx, cy, r) => ['circle', { cx, cy, r }];

const ICONS = {
  sparkles: [
    P('M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z'),
    P('M20 3v4'), P('M22 5h-4'), P('M4 17v2'), P('M5 18H3'),
  ],
  video: [P('m16 13 5.223 3.482a.5.5 0 0 0 .777-.416V7.87a.5.5 0 0 0-.752-.432L16 10.5'), ['rect', { x: 2, y: 6, width: 14, height: 12, rx: 2 }]],
  videoOff: [P('M10.66 6H14a2 2 0 0 1 2 2v2.5l5.248-3.062A.5.5 0 0 1 22 7.87v8.196'), P('M16 16a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h2'), P('m2 2 20 20')],
  chevronDown: [P('m6 9 6 6 6-6')],
  settings: [P('M20 7h-9'), P('M14 17H5'), C(17, 17, 3), C(7, 7, 3)],
  external: [P('M15 3h6v6'), P('M10 14 21 3'), P('M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6')],
  info: [C(12, 12, 10), P('M12 16v-4'), P('M12 8h.01')],
  locate: [C(12, 12, 10), P('M22 12h-4'), P('M6 12H2'), P('M12 6V2'), P('M12 22v-4')],
  alert: [P('m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3'), P('M12 9v4'), P('M12 17h.01')],
  refresh: [P('M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8'), P('M21 3v5h-5')],
  maximize: [P('M8 3H5a2 2 0 0 0-2 2v3'), P('M21 8V5a2 2 0 0 0-2-2h-3'), P('M3 16v3a2 2 0 0 0 2 2h3'), P('M16 21h3a2 2 0 0 0 2-2v-3')],
  minimize: [P('M8 3v3a2 2 0 0 1-2 2H3'), P('M21 8h-3a2 2 0 0 1-2-2V3'), P('M3 16h3a2 2 0 0 1 2 2v3'), P('M16 21v-3a2 2 0 0 1 2-2h3')],
  loader: [P('M21 12a9 9 0 1 1-6.219-8.56')],
  columns: [['rect', { x: 3, y: 3, width: 18, height: 18, rx: 2 }], P('M12 3v18')],
  copy: [['rect', { x: 8, y: 8, width: 14, height: 14, rx: 2, ry: 2 }], P('M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2')],
  trash: [P('M3 6h18'), P('M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6'), P('M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2')],
  globe: [C(12, 12, 10), P('M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20'), P('M2 12h20')],
};

const NS = 'http://www.w3.org/2000/svg';

export function icon(name, { size = 18, cls = '' } = {}) {
  const svg = document.createElementNS(NS, 'svg');
  const attrs = { viewBox: '0 0 24 24', width: size, height: size, fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true', class: `a4k-icon ${cls}`.trim() };
  for (const [k, v] of Object.entries(attrs)) svg.setAttribute(k, v);
  for (const [tag, a] of ICONS[name] || []) {
    const child = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(a)) child.setAttribute(k, v);
    svg.append(child);
  }
  return svg;
}

// Output size: 2x, or (display mode) only as large as the video is shown, between 1x and 2x.
export function outputSize(w, h, max, display) {
  let s = 2;
  if (display) s = Math.min(2, Math.max(1, Math.ceil(Math.min(display[0] / w, display[1] / h) * 4) / 4));
  s = Math.min(s, max / w, max / h);
  return [Math.floor(w * s), Math.floor(h * s)];
}

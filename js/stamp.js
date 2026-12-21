// Procedural stamp art: simple geometric shapes + the country outline. No emblems, no official designs.
const SHAPES = ['circle', 'rect', 'triangle', 'octagon'];
const INK = [215, 350, 150, 275, 22, 185, 330, 95];
const PATTERNS = ['solid', 'dashed', 'dots', 'ticks'];
const MOTIFS = ['diamonds', 'stripes', 'waves', 'dots'];

const esc = (s) => String(s).replace(/[&<>"]/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[m]));

function octagon(r) {
  const p = [];
  for (let i = 0; i < 8; i++) {
    const a = (Math.PI / 4) * i + Math.PI / 8;
    p.push((100 + r * Math.cos(a)).toFixed(1) + ',' + (100 + r * Math.sin(a)).toFixed(1));
  }
  return 'M' + p.join('L') + 'Z';
}
const SHAPE_PATH = {
  circle: 'M12,100a88,88 0 1,0 176,0a88,88 0 1,0 -176,0Z',
  rect: 'M20,28H180a8,8 0 0 1 8,8V164a8,8 0 0 1 -8,8H20a8,8 0 0 1 -8,-8V36a8,8 0 0 1 8,-8Z',
  triangle: 'M100,10L192,172H8Z',
  octagon: octagon(92),
};
// layout per shape: outline box centre/size, name & date baseline, available text width
const LAYOUT = {
  circle: { cx: 100, cy: 100, w: 92, h: 56, ny: 52, dy: 158, tw: 130 },
  rect: { cx: 100, cy: 100, w: 120, h: 62, ny: 56, dy: 156, tw: 150 },
  triangle: { cx: 100, cy: 112, w: 62, h: 44, ny: 150, dy: 163, tw: 130 },
  octagon: { cx: 100, cy: 100, w: 92, h: 56, ny: 50, dy: 160, tw: 130 },
};

export function stampSVG(c, name, dateText, outline, uid = '') {
  let h = Math.imul(parseInt(c.num, 10) + 7, 2654435761) >>> 0; h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0; h = (h ^ (h >>> 13)) >>> 0;
  const shape = SHAPES[h % 4];
  const pattern = PATTERNS[(h >>> 3) % 4];
  const motif = MOTIFS[(h >>> 6) % 4];
  const hue = INK[(h >>> 9) % INK.length];
  const ink = `hsl(${hue} 55% 36%)`;
  const L = LAYOUT[shape];
  const id = 's' + c.iso + uid;
  const label = name.toLocaleUpperCase(document.documentElement.lang || 'en');
  let fs = Math.min(17, L.tw / (label.length * 0.64));
  let tl = '';
  if (fs < 9) { fs = 9; tl = ` textLength="${L.tw}" lengthAdjust="spacingAndGlyphs"`; }
  const sw = pattern === 'dots' ? 3 : pattern === 'ticks' ? 6 : 2.2;
  const dash = { solid: '', dashed: 'stroke-dasharray="9 5"', dots: 'stroke-dasharray="0.1 7" stroke-linecap="round"', ticks: 'stroke-dasharray="2 5"' }[pattern];
  let m = '';
  if (motif === 'stripes') for (let i = -4; i < 14; i++) m += `<path d="M${i * 16 - 10},0L${i * 16 + 190},200" />`;
  else if (motif === 'waves') for (let y = 30; y < 200; y += 20) m += `<path d="M0,${y}q12.5,-9 25,0t25,0t25,0t25,0t25,0t25,0t25,0t25,0"/>`;
  else if (motif === 'diamonds') for (let x = 20; x < 200; x += 36) for (let y = 20; y < 200; y += 36) m += `<path d="M${x},${y - 7}l7,7l-7,7l-7,-7Z" />`;
  else for (let x = 14; x < 200; x += 18) for (let y = 14; y < 200; y += 18) m += `<circle cx="${x}" cy="${y}" r="1.6" />`;
  const o = outline
    ? `<g transform="translate(${L.cx - L.w / 2} ${L.cy - L.h / 2})" fill="${ink}" fill-opacity=".78" stroke="${ink}" stroke-width=".8" stroke-linejoin="round"><path vector-effect="non-scaling-stroke" d="${outline.d}" transform="${outline.t(L.w, L.h)}"/></g>`
    : `<g fill="${ink}" opacity=".5"><circle cx="${L.cx}" cy="${L.cy}" r="14"/></g>`;
  return `<svg class="stamp" viewBox="0 0 200 200" role="img" aria-label="${esc(name)}" xmlns="http://www.w3.org/2000/svg">
<defs><clipPath id="${id}"><path d="${SHAPE_PATH[shape]}"/></clipPath></defs>
<g filter="url(#ink)" color="${ink}">
<g clip-path="url(#${id})" stroke="${ink}" fill="${ink}" opacity=".13" stroke-width="2">${m}</g>
<path d="${SHAPE_PATH[shape]}" fill="none" stroke="${ink}" stroke-width="4.5" stroke-linejoin="round"/>
<path d="${SHAPE_PATH[shape]}" fill="none" stroke="${ink}" stroke-width="${sw}" ${dash} transform="translate(100 100) scale(.86) translate(-100 -100)"/>
${o}
<text x="100" y="${L.ny}" text-anchor="middle" font-family="'Courier New',Courier,monospace" font-weight="700" font-size="${fs.toFixed(1)}" fill="${ink}"${tl}>${esc(label)}</text>
<text x="100" y="${L.dy}" text-anchor="middle" font-family="'Courier New',Courier,monospace" font-weight="700" font-size="11" letter-spacing="1" fill="${ink}">${esc(dateText)}</text>
</g></svg>`;
}

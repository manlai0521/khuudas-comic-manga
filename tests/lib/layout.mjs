// Самбар дээрх бичвэрийн байрлалыг хөтөчгүйгээр тооцно.
// CSS-ийн дүрмийг (зай, хүрээ, үсгийн хэмжээ) энд давтан бичсэн. Жинхэнэ хөтөчийн шалгалт: npm run test:browser
import { readFileSync } from 'node:fs';
import { attr } from './site.mjs';

const RUBIK = JSON.parse(readFileSync(new URL('./rubik-widths.json', import.meta.url), 'utf8'));
const clamp = (a, v, b) => Math.min(Math.max(a, v), b);

export function textWidth(t, size, weight) {
  let w = 0;
  for (const ch of t) w += RUBIK[weight][ch] ?? 700;
  return (w * size) / 1000;
}
export function wrap(t, size, weight, max) {
  const lines = []; let line = '';
  // хөтөч зураасны дараа мөр таслаж болдог
  for (const w of t.split(/ |(?<=\p{L}-)(?=\p{L})/u)) {
    const glue = line && !line.endsWith('-') ? ' ' : '';
    if (line && textWidth(line + glue + w, size, weight) > max) { lines.push(line); line = w; } else line += glue + w;
  }
  return [...lines, line];
}

/* Хуудасны өөрийн place() функц: бөмбөлгийг самбарт багтааж, давхцлыг салгадаг */
export function placer(html) {
  const src = html.match(/^function place\([\s\S]*?^\}/m)?.[0];
  return src ? new Function(`${src};return place`)() : () => {};
}

const num = (s, k) => { const m = s.match(new RegExp(`(?:^|;)${k}:(-?[\\d.]+)%`)); return m ? +m[1] : null; };

/* Нэг бөмбөлгийн хайрцаг, самбарын дотоод зүүн дээд өнцгөөс px-ээр */
export function bubbleBox(b, W, H, cqw, css) {
  const cls = b.cls.split(' '), yell = cls.includes('y'), bx = cls.includes('bx');
  const size = yell ? clamp(14, css.yell * cqw, bx ? 24 : 20) : clamp(12.5, css.size * cqw, bx ? 20 : 17);
  const weight = yell ? 900 : 500, border = yell ? 3 : 2, px = 0.7 * size + border, py = 0.45 * size + border;
  const max = (W * num(b.style, bx ? 'max-width' : 'width')) / 100;
  const lines = wrap(b.text, size, weight, max - 2 * px), longest = Math.max(...lines.map((l) => textWidth(l, size, weight)));
  const grow = css.grow ? Math.max(...wrap(b.text, size, weight, 0).map((l) => textWidth(l, size, weight))) + 2 * px : 0; // min-width:min-content
  const w = Math.max(grow, bx ? Math.min(max, longest + 2 * px) : max), h = lines.length * size * 1.28 + 2 * py;
  const l = num(b.style, 'left'), r = num(b.style, 'right'), t = num(b.style, 'top'), bt = num(b.style, 'bottom');
  const x = r != null ? W * (1 - r / 100) - w : (W * l) / 100 - (/translate:-50%/.test(b.style) ? w / 2 : 0);
  const y = t != null ? (H * t) / 100 : H * (1 - bt / 100) - h;
  return { x, y, w, h, size, lines: lines.length, wide: longest - (w - 2 * px) };
}

/* Бүлгийн бүх самбарын хэмжээг дэлгэцийн өргөнөөр тооцно */
export function layout(chapter, html, screen) {
  const own = html.includes('#pn{max-width:1100px'); // Нууц товчоо өөрийн загвартай
  const phone = screen <= 600, out = [];
  const css = { size: +html.match(/\.b\{[^}]*clamp\(12\.5px,([\d.]+)cqw/)[1], yell: +html.match(/\.b\.y\{[^}]*clamp\(14px,([\d.]+)cqw/)[1], grow: /\.b\{[^}]*min-width:min-content/.test(html) };
  const place = placer(html);
  const stack = /@media \(max-width:600px\)\{\.row\{flex-direction:column\}/.test(html);
  const page = Math.min(screen, own ? 1100 : 720) - 2 * (own && phone ? 4 : 8);
  for (const mpg of chapter.page.split('<section class="mpg').slice(1)) {
    const content = (own ? Math.min(page, 800) : page) - 2 * (mpg.startsWith(' imp') ? (phone ? 5 : 10) : 12);
    for (const row of mpg.split('<div class="row">').slice(1)) {
      const figs = [...row.matchAll(/<figure[^>]*id="p(\d+)"[^>]*>/g)].map((m) => ({ i: +m[1], ai: / ai"/.test(m[0]), im: / im/.test(m[0]), ratio: +(attr(m[0], 'style').match(/aspect-ratio:400\/(\d+)/)?.[1] ?? 0) }));
      const column = figs.length === 1 || figs.some((f) => f.ai) || (phone && (stack || figs.some((f) => f.im)));
      const flex = figs.reduce((a, f) => a + 400 / f.ratio, 0);
      for (const f of figs) {
        if (f.im) continue;
        const w = column ? content : ((content - 9 * (figs.length - 1)) * (400 / f.ratio)) / flex, W = w - 6, H = (w * f.ratio) / 400 - 6;
        const boxes = chapter.panels[f.i].bubbles.map((b) => ({ ...bubbleBox(b, W, H, content / 100, css), text: b.text, cls: b.cls }));
        place(boxes, W, H);
        out.push({ i: f.i, W, H, boxes });
      }
    }
  }
  return out;
}

/* Хайрцаг самбараас хэдэн px гарсан, өөр хайрцагтай хэдэн px давхцсан */
export function problems(panels) {
  const out = [];
  for (const p of panels) p.boxes.forEach((b, j) => {
    const cut = Math.max(-b.x, -b.y, b.x + b.w - p.W, b.y + b.h - p.H);
    if (cut > 1) out.push({ i: p.i, kind: 'гарсан', px: Math.round(cut), text: b.text });
    if (b.wide > 1) out.push({ i: p.i, kind: 'урт үг', px: Math.round(b.wide), text: b.text });
    for (const o of p.boxes.slice(j + 1)) {
      const w = Math.min(b.x + b.w, o.x + o.w) - Math.max(b.x, o.x), h = Math.min(b.y + b.h, o.y + o.h) - Math.max(b.y, o.y);
      if (w > 2 && h > 2) out.push({ i: p.i, kind: 'давхцсан', px: Math.round(Math.min(w, h)), text: b.text + ' × ' + o.text });
    }
  });
  return out;
}

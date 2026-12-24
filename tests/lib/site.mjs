// Хуудсуудыг хөтөчгүйгээр ажиллуулж, гарсан HTML-ийг нь шалгахад хэрэглэх туслах функцууд.
// Нэмэлт сан суулгах шаардлагагүй: зөвхөн Node.
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import vm from 'node:vm';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const read = (f) => readFileSync(path.join(ROOT, f), 'utf8');

/* index.html, cover.jpg хоёртой хавтас бүр нэг комик. Шинэ комик нэмэхэд тест өөрөө олно. */
export const COMICS = readdirSync(ROOT, { withFileTypes: true })
  .filter((d) => d.isDirectory() && !d.name.startsWith('.') && existsSync(path.join(ROOT, d.name, 'index.html')) && existsSync(path.join(ROOT, d.name, 'cover.jpg')))
  .map((d) => d.name).sort();

export const library = () => JSON.parse(read('khuudas-san.html').match(/\/\*BUILTIN\*\/([\s\S]*?)\/\*END\*\//)[1]);

export const text = (s) => s.replace(/<[^>]*>/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
export const attr = (tag, name) => tag.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1];

function element(id, tag = '') {
  const on = {}, attrs = {}, cls = new Set((tag.match(/\sclass="([^"]*)"/)?.[1] ?? '').split(' '));
  return {
    id, innerHTML: '', textContent: '', hidden: /\shidden[\s>]/.test(tag), value: '', href: '', style: {}, dataset: {}, offsetHeight: 60, on, attrs,
    classList: {
      add: (c) => cls.add(c), remove: (c) => cls.delete(c), contains: (c) => cls.has(c),
      toggle: (c, f) => { const v = f ?? !cls.has(c); if (v) cls.add(c); else cls.delete(c); return v; },
    },
    addEventListener: (t, f) => { (on[t] ??= []).push(f); },
    fire(t, target) { for (const f of on[t] || []) f({ target: target ?? this, preventDefault() {}, stopPropagation() {} }); },
    setAttribute: (k, v) => { attrs[k] = String(v); }, getAttribute: (k) => attrs[k] ?? null, removeAttribute: (k) => { delete attrs[k]; },
    querySelector: () => element('?'), querySelectorAll: () => [],
    getBoundingClientRect: () => ({ top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0 }),
    scrollIntoView() {}, append() {}, focus() {}, showModal() {}, close() {},
  };
}

/* HTML файлын скриптийг хуурамч DOM дээр ажиллуулна. Скрипт алдаа шидвэл дуудагчид нь хүрнэ. */
export function open(file, { pathname = '/' + file.replace(/index\.html$/, ''), hash = '', storage = {}, api } = {}) {
  const html = read(file), ids = new Map(), win = {};
  for (const m of html.replace(/<script>[\s\S]*<\/script>/, '').matchAll(/<[a-z][^>]*\sid="([^"]+)"[^>]*>/g)) ids.set(m[1], element(m[1], m[0]));
  const listen = (t, f) => { (win[t] ??= []).push(f); };
  const location = {
    pathname, origin: 'http://x', get href() { return 'http://x' + pathname + this.hash; },
    get hash() { return hash; },
    set hash(v) { const n = v ? '#' + String(v).replace(/^#/, '') : ''; if (n === hash) return; hash = n; for (const f of win.hashchange || []) f({}); },
  };
  const ls = { getItem: (k) => (k in storage ? storage[k] : null), setItem: (k, v) => { storage[k] = String(v); }, removeItem: (k) => { delete storage[k]; } };
  const g = {
    console, URL, location, localStorage: ls, sessionStorage: ls, scrollY: 0, innerWidth: 1280,
    document: { getElementById: (i) => ids.get(i) ?? null, querySelector: (s) => ids.get('sel:' + s) ?? ids.set('sel:' + s, element(s)).get('sel:' + s), querySelectorAll: () => [], addEventListener: listen, createElement: (t) => element(t), createRange: () => ({ selectNodeContents() {}, getClientRects: () => [] }), body: element('body') },
    addEventListener: listen, scrollTo() {}, matchMedia: () => ({ matches: false }), requestAnimationFrame: (f) => f(),
    getComputedStyle: () => ({}), IntersectionObserver: class { observe() {} disconnect() {} },
    fetch: async () => (api ? { ok: true, status: 200, json: async () => api } : Promise.reject(new Error('offline'))),
    setTimeout, clearTimeout,
  };
  g.window = g;
  vm.runInNewContext(html.slice(html.indexOf('<script>') + 8, html.lastIndexOf('</script>')), g, { filename: file });
  return { html, $: (i) => ids.get(i), location, storage, key: (key) => { for (const f of win.keydown || []) f({ key, preventDefault() {}, target: {} }); } };
}

/* Комикийн бүх бүлгийг нэг нэгээр нь нээж, самбар бүрийг буцаана. */
export function readComic(file, opts) {
  const page = open(file, opts);
  const cards = [...page.$('ls').innerHTML.matchAll(/<button class="ch" data-c="([^"]+)">([\s\S]*?)<\/button>/g)].map((m) => ({ id: m[1], html: m[2], title: text(m[2].match(/<b>([\s\S]*?)<\/b>/)[1]), count: +m[2].match(/<em>(\d+) самбар/)[1] }));
  const chapters = cards.map((c) => {
    page.location.hash = c.id;
    const html = page.$('pn').innerHTML;
    const panels = [...html.matchAll(/<figure class="pan[\s\S]*?<\/figure>/g)].map((m) => {
      const h = m[0], fig = h.match(/<figure[^>]*>/)[0];
      return {
        id: attr(fig, 'id'), index: attr(fig, 'data-i'), html: h, img: /<img/.test(h) ? h.match(/<img[^>]*>/)[0] : null,
        images: [...h.matchAll(/<(?:img|image)\s[^>]*?(?:src|href)="([^"]*)"/g)].map((x) => x[1]),
        bubbles: [...h.matchAll(/<div class="b ([^"]*)" style="([^"]*)">([\s\S]*?)<\/div>/g)].map((x) => ({ cls: x[1], style: x[2], text: text(x[3]) })),
      };
    });
    return { ...c, page: html, panels, bar: page.$('rt').textContent, end: page.$('en').innerHTML };
  });
  return { page, cards, chapters };
}

/* webp ба jpeg зургийн жинхэнэ хэмжээ */
export function imageSize(file) {
  const b = readFileSync(path.join(ROOT, file));
  if (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') {
    const t = b.toString('latin1', 12, 16);
    if (b.readUInt32LE(4) + 8 > b.length) throw new Error('тасарсан файл');
    if (t === 'VP8 ') return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
    if (t === 'VP8L') { const v = b.readUInt32LE(21); return [(v & 0x3fff) + 1, ((v >> 14) & 0x3fff) + 1]; }
    if (t === 'VP8X') return [b.readUIntLE(24, 3) + 1, b.readUIntLE(27, 3) + 1];
  }
  if (b[0] === 0xff && b[1] === 0xd8) {
    if (b[b.length - 2] !== 0xff || b[b.length - 1] !== 0xd9) throw new Error('тасарсан файл');
    for (let i = 2; i < b.length;) {
      const m = b[i + 1], n = b.readUInt16BE(i + 2);
      if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)];
      i += 2 + n;
    }
  }
  throw new Error('танигдаагүй зураг');
}

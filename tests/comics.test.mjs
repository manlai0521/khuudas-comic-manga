// Комик бүрийн тест: нээгдэх эсэх, дараалал, зураг, холбоос, бичвэрийн багтаамж.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, statSync } from 'node:fs';
import path from 'node:path';
import { ROOT, COMICS, read, open, readComic, imageSize, attr, text } from './lib/site.mjs';
import { layout, problems, placer } from './lib/layout.mjs';

const PHONES = [320, 360, 390, 430], WIDE = [601, 768, 1280];
const none = (list, msg) => assert.equal(list.length, 0, `${msg}:\n  ${list.slice(0, 40).join('\n  ')}`);
const local = (src) => src.split(/[?#]/)[0].replace(/^\//, '');

/* Дотоод холбоос аль файл руу очихыг Vercel (cleanUrls) ба GitHub Pages-ийн дүрмээр олно */
function target(href, file) {
  const p = local(new URL(href, 'http://x/' + file).pathname);
  return [p, p + '.html', path.join(p, 'index.html')].find((f) => existsSync(path.join(ROOT, f)) && statSync(path.join(ROOT, f)).isFile());
}

test('11-ээс доошгүй комик бий', () => assert.ok(COMICS.length >= 11, COMICS.join(', ')));

for (const file of ['index.html', ...COMICS.map((c) => c + '/index.html')]) {
  describe(file, () => {
    const html = read(file);
    let c; // нээгдэхгүй бол бүх тест унана
    const comic = () => (c ??= readComic(file));

    test('алдаагүй нээгдэж, нүүр, бүлэг, дүрүүд нь гарна', () => {
      const { page, chapters } = comic();
      assert.ok(chapters.length >= 3);
      assert.match(page.$('hs').innerHTML, /<(path|rect|g)/, 'нүүр зураг хоосон');
      assert.match((page.$('cs') ?? page.$('cast')).innerHTML, /<figure>/, '«Гол дүрүүд» хоосон');
      assert.ok(text(html.match(/<title>(.*?)<\/title>/)[1]));
    });

    test('зурганд код, undefined, NaN орж ирээгүй', () => {
      const { page, chapters } = comic(), bad = [];
      const look = (where, s) => { const m = s.match(/.{0,30}(undefined|NaN|=&gt;|=>|\[object|\$\{).{0,50}/); if (m) bad.push(`${where}: ${m[0]}`); };
      for (const ch of chapters) ch.panels.forEach((p, i) => look(`${ch.id}, ${i + 1}-р самбар`, p.html));
      for (const id of ['hs', 'ls', 'cs', 'cast']) if (page.$(id)) look(id, page.$(id).innerHTML);
      none(bad, 'Зурагт орсон гадны бичвэр');
    });

    test('бүлгүүд дараалалтай, «Дараагийн бүлэг» зөв бүлэг рүү очно', () => {
      const { cards, chapters } = comic();
      assert.deepEqual(cards.map((x) => x.id), cards.map((_, i) => `ch${i + 1}`));
      chapters.forEach((ch, i) => {
        assert.equal(ch.bar, `${i + 1}. ${ch.title}`);
        assert.equal(attr(ch.end.match(/<button[^>]*>/)[0], 'data-go'), chapters[i + 1]?.id ?? 'home', ch.id);
      });
    });

    test('самбар, хуудас дараалалтай, тоо нь жагсаалттай таарна', () => {
      for (const ch of comic().chapters) {
        assert.deepEqual(ch.panels.map((p) => p.id), ch.panels.map((_, i) => 'p' + i), ch.id);
        assert.equal(ch.panels.length, ch.count, `${ch.id}: жагсаалтад бичсэн самбарын тоо`);
        const pages = [...ch.page.matchAll(/<span class="pno">(\d+)</g)].map((m) => +m[1]);
        assert.deepEqual(pages, pages.map((_, i) => i + 1), `${ch.id}: хуудасны дугаар`);
      }
    });

    test('самбар бүр зурагтай, хоосон бөмбөлөг алга', () => {
      const bad = [];
      for (const ch of comic().chapters) ch.panels.forEach((p, i) => {
        const at = `${ch.id}, ${i + 1}-р самбар`;
        if (!p.img && !/<svg[^>]*>\s*<\w/.test(p.html)) bad.push(at + ': зураг хоосон');
        if (p.img && !attr(p.img, 'alt')) bad.push(at + ': зургийн тайлбар (alt) алга');
        for (const b of p.bubbles) if (!b.text) bad.push(at + ': хоосон бөмбөлөг');
      });
      none(bad, 'Дутуу самбар');
    });

    test('зургийн файлууд бий, эвдрээгүй, хэмжээ нь таарна', () => {
      const bad = [];
      for (const ch of comic().chapters) ch.panels.forEach((p, i) => {
        for (const src of p.images) {
          const at = `${ch.id}, ${i + 1}-р самбар, ${src}`;
          try {
            const [w, h] = imageSize(local(src));
            const [x, y] = p.img ? [+attr(p.img, 'width'), +attr(p.img, 'height')] : p.html.match(/viewBox="0 0 (\d+) (\d+)/).slice(1).map(Number);
            if (Math.abs(x / y / (w / h) - 1) > 0.02) bad.push(`${at}: ${w}×${h} зургийг ${x}×${y} гэж тавьсан`);
          } catch (e) { bad.push(`${at}: ${e.code === 'ENOENT' ? 'файл алга' : e.message}`); }
        }
      });
      none(bad, 'Эвдэрсэн зураг');
    });

    test('зургийн доторх лавлагаа (өнгө шилжилт, хээ) бүгд бий', () => {
      const { page, chapters } = comic(), ids = new Set([...html.matchAll(/\sid="([^"$]+)"/g)].map((m) => m[1])), bad = new Set();
      for (const s of [page.$('hs').innerHTML, ...chapters.map((x) => x.page)]) {
        const own = new Set([...s.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
        for (const m of s.matchAll(/url\(#([^)]+)\)/g)) if (!ids.has(m[1]) && !own.has(m[1])) bad.add(m[1]);
      }
      none([...bad], 'Байхгүй лавлагаа');
    });

    test('холбоосууд бодит хуудас руу очно', () => {
      const hrefs = [...html.slice(0, html.indexOf('<script>')).matchAll(/<a [^>]*href="([^"]+)"/g)].map((m) => m[1]).filter((h) => !/^(https?:|mailto:)/.test(h));
      assert.ok(hrefs.some((h) => target(h, file) === 'khuudas-san.html'), 'комикийн сан руу очих холбоос алга');
      none(hrefs.filter((h) => !target(h, file)), 'Ажиллахгүй холбоос');
    });

    test('уншсан газраа санаж, «Үргэлжлүүлэх» товчоор буцаж очно', () => {
      const a = open(file);
      assert.equal(a.$('cont').hidden, true, 'анх орход «Үргэлжлүүлэх» харагдах ёсгүй');
      a.location.hash = 'ch2';
      const b = open(file, { storage: a.storage });
      assert.equal(b.$('cont').hidden, false);
      assert.match(b.$('cont').textContent, /2-р бүлэг/);
      b.$('cont').fire('click');
      assert.equal(b.location.hash, '#ch2');
      assert.equal(b.$('rd').hidden, false);
      b.location.hash = 'home';
      b.$('go').fire('click');
      assert.equal(b.location.hash, '#ch1');
    });

    test('байхгүй бүлгийн хаягаар ороход нүүр гарна', () => {
      const p = open(file, { hash: '#ch999' });
      assert.equal(p.$('home').hidden, false);
      assert.equal(p.$('rd').hidden, true);
    });

    for (const [name, widths] of [['утсан дээр', PHONES], ['таблет, компьютер дээр', WIDE]]) {
      test(`${name} бичвэр самбараас гарахгүй, давхцахгүй (${widths.join(', ')} px)`, () => {
        const bad = [];
        for (const w of widths) for (const ch of comic().chapters) for (const p of problems(layout(ch, html, w))) bad.push(`${w} px, ${ch.id}, ${p.i + 1}-р самбар: ${p.px} px ${p.kind}: ${p.text}`);
        none(bad, `${bad.length} газар бичвэр багтаагүй`);
      });
    }
  });
}

describe('Нууц товчоо', () => {
  test('нүүр хуудас ба nuuts-tovchoo/ нэг ижил комик', () => {
    const same = (f) => read(f).split('\n').filter((l) => !l.includes('class="lib"')).join('\n');
    assert.ok(same('index.html') === same('nuuts-tovchoo/index.html'), 'index.html ба nuuts-tovchoo/index.html зөрсөн: зургийг хоёуланд нь оруулна уу');
  });

  test('29 бүлэг 1–282-р зүйлийг алгасалгүй дараалуулна', () => {
    const r = readComic('index.html').chapters.map((c) => c.html.match(/§(\d+)–(\d+)/).slice(1).map(Number));
    assert.equal(r.length, 29);
    assert.equal(r[0][0], 1);
    assert.equal(r.at(-1)[1], 282);
    const bad = r.slice(1).flatMap(([a], i) => (a > r[i][1] + 1 || a < r[i][0] ? [`${i + 1}-р бүлэг §${r[i].join('–')}, дараагийнх нь §${a}-аас`] : []));
    none(bad, 'Алгассан зүйл');
  });

  test('шинэ зураг бүрийн бичвэрийн байрлал (BX) бөмбөлгийнх нь тоотой таарна', () => {
    const bad = [];
    for (const c of readComic('index.html').chapters) c.panels.forEach((p, i) => {
      if (!/class="pan ai"/.test(p.html)) return;
      if (p.bubbles.some((b) => !b.cls.split(' ').includes('bx'))) bad.push(`${c.id}, ${i + 1}-р самбар`);
    });
    none(bad, 'BX мөр дутуу');
  });

  test('хэрэглэгчийн тогтоосон нэрийн бичлэг хэвээр', () => {
    const s = readComic('index.html').chapters.map((c) => text(c.page) + c.panels.map((p) => (p.img ? attr(p.img, 'alt') : '')).join(' ')).join(' ');
    for (const n of ['Алун гуа', 'Добу мэргэн', 'Тогоцог өндөр', 'Хорилдай мэргэн', 'Ган мөрөн', 'Бөртэ чоно']) assert.ok(s.includes(n), n);
  });
});

describe('place(): бөмбөлөг байрлуулах функц', () => {
  // [хаана, самбарын өргөн, өндөр, [x, y, өргөн, өндөр]…]: Chrome дээр 320 px өргөнд хэмжсэн бодит утгууд
  const REAL = [
    ['Хубилай хаан, 2-р бүлэг, 9-р самбар', 259, 193, [8, 6, 166, 111], [135, 112, 83, 90]],
    ['Чингүнжав, 3-р бүлэг, 3-р самбар', 259, 233, [57, 58, 145, 47], [57, 107, 145, 63], [57, 149, 145, 63]],
  ];
  const run = (W, H, ...b) => { const B = b.map(([x, y, w, h]) => ({ x, y, w, h })); placer(read('anu-khatan/index.html'))(B, W, H); return B; };

  for (const [name, W, H, ...b] of REAL) test(`${name}: жижиг утсан дээр ч давхцахгүй`, () => {
    const B = run(W, H, ...b).map((x) => ({ ...x, wide: 0, text: '' }));
    assert.deepEqual(problems([{ i: 0, W, H, boxes: B }]), []);
  });
  test('зөв байрласан бөмбөлгийг хөдөлгөхгүй', () => {
    const b = [[10, 10, 100, 40], [150, 30, 100, 40], [20, 120, 100, 40]];
    assert.deepEqual(run(300, 200, ...b), b.map(([x, y, w, h]) => ({ x, y, w, h })));
  });
  test('бүх комик ижил функцтэй', () => {
    const src = (f) => read(f).match(/^function place\([\s\S]*?^function tidy.*$/m)[0];
    for (const c of COMICS) assert.equal(src(c + '/index.html'), src('index.html'), c);
  });
});

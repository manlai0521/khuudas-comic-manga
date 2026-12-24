// Хуудас сан (khuudas-san.html) ба README-ийн тест.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { COMICS, library, open, read, readComic, imageSize } from './lib/site.mjs';

const EMPTY = { mode: 'none', series: {}, chapters: {} };
const tick = () => new Promise((r) => setTimeout(r, 20));
const titles = (p) => [...p.$('grid').innerHTML.matchAll(/<h3>(.*?)<\/h3>/g)].map((m) => m[1]);
async function shelf(opts = { api: EMPTY }) { const p = open('khuudas-san.html', opts); await tick(); return p; }

test('сан ба README-д хавтастай комик бүр байна, илүү нь алга', () => {
  assert.deepEqual(library().map((b) => b.href).sort(), COMICS.map((c) => c + '/'));
  const readme = [...read('README.md').matchAll(/^\| `\/([a-z0-9-]+)\/` \|/gm)].map((m) => m[1]).sort();
  assert.deepEqual(readme, COMICS);
});

for (const b of library()) test(`${b.title}: бүлэг, самбарын тоо, хавтас зөв`, () => {
  const { chapters } = readComic(b.href + 'index.html');
  assert.equal(b.nch, chapters.length, 'бүлгийн тоо');
  assert.equal(b.npn, chapters.reduce((a, c) => a + c.panels.length, 0), 'самбарын тоо');
  for (const f of [b.cover, b.href + 'cover.jpg']) assert.ok(imageSize(f)[0] >= 300, f);
});

test('сервер хариу өгөхийг хүлээлгүй комикууд харагдана', () => {
  const p = open('khuudas-san.html', { api: EMPTY }); // хариу ирэхээс өмнөх агшин
  assert.equal(titles(p).length, library().length);
  assert.equal(p.$('stS').textContent, library().length);
  assert.ok(p.$('status').classList.contains('hide'), '«Сан ачаалж байна…» гэж харагдана');
});

test('сервергүй газар (GitHub Pages) ч комикууд харагдана', async () => {
  const p = await shelf({});
  assert.equal(titles(p).length, library().length);
  assert.ok(p.$('status').classList.contains('hide'));
});

test('хайлт, төрөл зүйлийн шүүлтүүр ажиллана', async () => {
  const p = await shelf();
  p.$('q').value = 'хубилай'; p.$('q').fire('input');
  assert.deepEqual(titles(p), ['Хубилай хаан']);
  p.$('q').value = ''; p.$('q').fire('input');
  const chip = { dataset: { g: 'Түүхэн сурвалж' } };
  p.$('chips').fire('click', { closest: () => chip });
  assert.deepEqual(titles(p), library().filter((b) => b.genres.includes('Түүхэн сурвалж')).map((b) => b.title));
});

test('«Бүлэг олонтой» эрэмбэ бүлгийн тоогоор эрэмбэлнэ', async () => {
  const p = await shelf(), n = Object.fromEntries(library().map((b) => [b.title, b.nch]));
  p.$('sort').value = 'ch'; p.$('sort').fire('change');
  const got = titles(p).map((t) => n[t]);
  assert.deepEqual(got, [...got].sort((a, b) => b - a), titles(p).join(', '));
});

test('«Нэрээр А–Я» эрэмбэ монгол цагаан толгойгоор эрэмбэлнэ', async () => {
  const p = await shelf();
  p.$('sort').value = 'az'; p.$('sort').fire('change');
  const abc = 'абвгдеёжзийклмноөпрстуүфхцчшщъыьэюя', key = (t) => [...t.toLowerCase()].map((c) => String.fromCharCode(48 + abc.indexOf(c) + 1)).join('');
  assert.deepEqual(titles(p), [...titles(p)].sort((a, b) => (key(a) < key(b) ? -1 : 1)));
});

import { readLibrary, mutate, deleteFiles, checkKey, mode, isFileUrl, HttpError } from '../lib/store.js';

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });

const str = (v, max) => String(v ?? '').trim().slice(0, max);
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const okId = (v) => typeof v === 'string' && /^[a-z0-9]{6,32}$/.test(v);

export async function GET() {
  try {
    const { lib } = await readLibrary();
    return json({ mode: mode(), ...lib });
  } catch (e) {
    console.error(e);
    return json({ error: 'read_failed' }, 500);
  }
}

export async function POST(request) {
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: 'bad_json' }, 400);
  }
  if (mode() === 'none') return json({ error: 'not_configured' }, 503);
  if (!checkKey(request.headers.get('x-admin-key'))) return json({ error: 'unauthorized' }, 401);

  const op = body?.op;
  if (op === 'login') return json({ ok: true });

  try {
    let trash = [];
    const { lib, out } = await mutate((lib) => {
      trash = [];
      const now = Date.now();

      if (op === 'saveSeries') {
        const it = body.item || {};
        const id = okId(it.id) ? it.id : newId();
        const old = lib.series[id];
        const coverUrl = isFileUrl(it.coverUrl) ? it.coverUrl : null;
        if (old?.coverUrl && old.coverUrl !== coverUrl) trash.push(old.coverUrl);
        const title = str(it.title, 120);
        if (!title) throw new HttpError('title_required', 400);
        lib.series[id] = {
          title,
          type: it.type === 'manga' ? 'manga' : 'comic',
          dir: it.dir === 'rtl' ? 'rtl' : 'ltr',
          author: str(it.author, 80),
          genres: (Array.isArray(it.genres) ? it.genres : []).map((g) => str(g, 40)).filter(Boolean).slice(0, 12),
          desc: str(it.desc, 2000),
          coverUrl,
          createdAt: old?.createdAt || now,
          updatedAt: now,
        };
        return id;
      }

      if (op === 'saveChapter') {
        const it = body.item || {};
        if (!lib.series[it.seriesId]) throw new HttpError('series_not_found', 404);
        const id = okId(it.id) ? it.id : newId();
        const old = lib.chapters[id];
        const pages = (Array.isArray(it.pages) ? it.pages : []).filter(isFileUrl).slice(0, 500);
        if (old) trash.push(...old.pages.filter((p) => !pages.includes(p)));
        lib.chapters[id] = {
          seriesId: it.seriesId,
          num: Number.isFinite(+it.num) ? +it.num : 0,
          title: str(it.title, 120),
          pages,
          createdAt: old?.createdAt || now,
        };
        lib.series[it.seriesId].updatedAt = now;
        return id;
      }

      if (op === 'deleteChapter') {
        const c = lib.chapters[body.id];
        if (c) {
          trash.push(...c.pages);
          delete lib.chapters[body.id];
        }
        return body.id;
      }

      if (op === 'deleteSeries') {
        const s = lib.series[body.id];
        if (s) {
          if (s.coverUrl) trash.push(s.coverUrl);
          for (const [cid, c] of Object.entries(lib.chapters)) {
            if (c.seriesId === body.id) {
              trash.push(...c.pages);
              delete lib.chapters[cid];
            }
          }
          delete lib.series[body.id];
        }
        return body.id;
      }

      throw new HttpError('unknown_op', 400);
    });
    // Зураг устгалт амжилтгүй болсон ч сангийн өөрчлөлт хадгалагдсан хэвээр
    await deleteFiles(trash).catch((e) => console.error('delete files', e));
    return json({ ok: true, id: out, mode: mode(), ...lib });
  } catch (e) {
    if (e instanceof HttpError) return json({ error: e.message }, e.status);
    console.error(e);
    return json({ error: 'write_failed' }, 500);
  }
}

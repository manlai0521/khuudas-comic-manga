// Хадгалах сан: Vercel дээр Vercel Blob, компьютер дээр .data хавтас.
import { promises as fs } from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const DATA = path.join(process.cwd(), '.data');
const LIB = 'library.json';

// blob: Vercel Blob холбогдсон; local: компьютер дээр; none: Vercel дээр Blob холбоогүй
export const mode = () =>
  process.env.BLOB_READ_WRITE_TOKEN ? 'blob' : process.env.VERCEL ? 'none' : 'local';

const empty = () => ({ series: {}, chapters: {} });

export class HttpError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

async function readBlob() {
  const { get, BlobNotFoundError } = await import('@vercel/blob');
  let r;
  try {
    r = await get(LIB, { access: 'public', useCache: false });
  } catch (e) {
    if (BlobNotFoundError && e instanceof BlobNotFoundError) return { lib: empty(), etag: null };
    throw e; // түр зуурын алдаа бол хоосон гэж үзэхгүй, өгөгдөл дарагдахаас сэргийлнэ
  }
  if (!r) return { lib: empty(), etag: null };
  const text = await new Response(r.stream).text();
  return { lib: JSON.parse(text), etag: r.blob.etag };
}

async function writeBlob(lib, etag) {
  const { put } = await import('@vercel/blob');
  await put(LIB, JSON.stringify(lib), {
    access: 'public',
    allowOverwrite: true,
    addRandomSuffix: false,
    contentType: 'application/json',
    cacheControlMaxAge: 60,
    ...(etag ? { ifMatch: etag } : {}),
  });
}

async function readLocal() {
  try {
    return { lib: JSON.parse(await fs.readFile(path.join(DATA, LIB), 'utf8')), etag: null };
  } catch (e) {
    if (e.code === 'ENOENT') return { lib: empty(), etag: null };
    throw e;
  }
}

async function writeLocal(lib) {
  await fs.mkdir(DATA, { recursive: true });
  const f = path.join(DATA, LIB);
  await fs.writeFile(f + '.tmp', JSON.stringify(lib, null, 1));
  await fs.rename(f + '.tmp', f);
}

export async function readLibrary() {
  const m = mode();
  if (m === 'blob') return readBlob();
  if (m === 'local') return readLocal();
  return { lib: empty(), etag: null };
}

// Уншаад, өөрчлөөд, бичнэ. Өөр хүн зэрэг бичсэн бол дахин оролдоно.
export async function mutate(fn) {
  for (let i = 0; ; i++) {
    const { lib, etag } = await readLibrary();
    const out = await fn(lib);
    try {
      if (mode() === 'blob') await writeBlob(lib, etag);
      else await writeLocal(lib);
      return { lib, out };
    } catch (e) {
      const conflict = /precondition|etag|412/i.test(`${e?.name} ${e?.message}`);
      if (conflict && i < 3) continue;
      throw e;
    }
  }
}

export async function deleteFiles(urls) {
  const list = urls.filter((u) => typeof u === 'string' && u);
  if (!list.length) return;
  if (mode() === 'blob') {
    const { del } = await import('@vercel/blob');
    const remote = list.filter(isBlobUrl);
    for (let i = 0; i < remote.length; i += 100) await del(remote.slice(i, i + 100));
  } else if (mode() === 'local') {
    for (const u of list) {
      if (u.startsWith('/files/')) await fs.rm(path.join(DATA, 'files', path.basename(u)), { force: true });
    }
  }
}

export async function saveLocalFile(name, buf) {
  const ext = (path.extname(name).toLowerCase().match(/^\.(jpe?g|png|webp|gif)$/) || ['.jpg'])[0];
  const base = path.basename(name, path.extname(name)).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40) || 'page';
  const file = `${base}-${crypto.randomBytes(5).toString('hex')}${ext}`;
  await fs.mkdir(path.join(DATA, 'files'), { recursive: true });
  await fs.writeFile(path.join(DATA, 'files', file), buf);
  return '/files/' + file;
}

export const isBlobUrl = (u) => {
  try {
    const x = new URL(u);
    return x.protocol === 'https:' && x.hostname.endsWith('.blob.vercel-storage.com');
  } catch {
    return false;
  }
};

export const isFileUrl = (u) =>
  typeof u === 'string' && (mode() === 'local' ? /^\/files\/[A-Za-z0-9_.-]+$/.test(u) : isBlobUrl(u));

// ADMIN_PASSWORD тохируулаагүй бол зөвхөн компьютер дээр нууц үггүй байршуулна.
export function checkKey(key) {
  const pw = process.env.ADMIN_PASSWORD;
  if (!pw) return mode() === 'local';
  if (typeof key !== 'string' || !key) return false;
  const h = (s) => crypto.createHash('sha256').update(s).digest();
  return crypto.timingSafeEqual(h(key), h(pw));
}

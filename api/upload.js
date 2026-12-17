// Зургийг хөтчөөс шууд Vercel Blob руу байршуулах эрх (token) олгоно.
// Ингэснээр 4.5 MB-ийн функцийн хязгаарт баригдахгүй.
import { handleUpload } from '@vercel/blob/client';
import { checkKey, mode } from '../lib/store.js';

export async function POST(request) {
  if (mode() !== 'blob') return Response.json({ error: 'not_configured' }, { status: 503 });
  let body;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: 'bad_json' }, { status: 400 });
  }
  try {
    const result = await handleUpload({
      body,
      request,
      onBeforeGenerateToken: async (pathname, clientPayload) => {
        if (!checkKey(clientPayload)) throw new Error('unauthorized');
        if (!/^comics\//.test(pathname)) throw new Error('bad_path');
        return {
          allowedContentTypes: ['image/jpeg', 'image/png', 'image/webp', 'image/gif'],
          maximumSizeInBytes: 32 * 1024 * 1024,
          addRandomSuffix: true,
        };
      },
    });
    return Response.json(result);
  } catch (e) {
    return Response.json({ error: e.message || 'upload_failed' }, { status: 400 });
  }
}

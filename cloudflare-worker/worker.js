/**
 * Cloudflare Worker for Panel Bazaar BD — R2 Bucket Binding ("hacksekker")
 *
 * Cloudflare Dashboard Setup:
 * 1. Workers & Pages -> Create -> Create Worker -> Deploy -> Edit code -> Paste this file.
 * 2. Settings -> Bindings -> Add -> R2 Bucket:
 *      Variable name: BUCKET
 *      R2 bucket:     hacksekker
 * 3. Settings -> Variables and Secrets -> Add:
 *      Type: Secret | Name: UPLOAD_SECRET | Value: <any strong random password>
 * 4. Add the Worker URL and the same UPLOAD_SECRET in AI Studio Secrets:
 *      R2_WORKER_URL="https://your-worker.your-subdomain.workers.dev"
 *      R2_WORKER_SECRET="<the exact same secret>"
 */

const SAFE_KEY_RE = /^thumb-[a-f0-9-]+\.(png|jpg|jpeg|webp|gif)$/;
const MAX_BYTES = 5 * 1024 * 1024; // 5 MB

const EXT_TO_MIME = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
};

const ALLOWED_MIMES = new Set(Object.values(EXT_TO_MIME));

function timingSafeEqual(a, b) {
  const enc = new TextEncoder();
  const ab = enc.encode(String(a));
  const bb = enc.encode(String(b));
  if (ab.length !== bb.length) return false;
  let diff = 0;
  for (let i = 0; i < ab.length; i++) {
    diff |= ab[i] ^ bb[i];
  }
  return diff === 0;
}

function hasValidImageMagicBytes(bytes, mimeType) {
  if (bytes.length < 12) return false;

  // PNG
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    return mimeType === 'image/png';
  }
  // JPEG
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return mimeType === 'image/jpeg';
  }
  // GIF
  if (bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x38) {
    return mimeType === 'image/gif';
  }
  // WEBP (RIFF....WEBP)
  if (
    bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
    bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50
  ) {
    return mimeType === 'image/webp';
  }

  return false;
}

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;

    if (!env.BUCKET) {
      return jsonResponse({ error: 'R2 bucket binding "BUCKET" is not configured' }, 500);
    }

    // Health check
    if (request.method === 'GET' && path === '/') {
      return jsonResponse({ ok: true, service: 'panel-bazaar-r2-worker' });
    }

    // Public image read: GET /media/<key> or GET /<key>
    if (request.method === 'GET' || request.method === 'HEAD') {
      const key = path.startsWith('/media/') ? path.slice(7) : path.slice(1);
      if (!SAFE_KEY_RE.test(key)) {
        return jsonResponse({ error: 'Not found' }, 404);
      }

      const object = await env.BUCKET.get(key);
      if (!object) {
        return jsonResponse({ error: 'Image not found' }, 404);
      }

      const ext = key.split('.').pop().toLowerCase();
      const headers = new Headers();
      headers.set('Content-Type', object.httpMetadata?.contentType || EXT_TO_MIME[ext] || 'application/octet-stream');
      headers.set('Cache-Control', 'public, max-age=31536000, immutable');
      headers.set('X-Content-Type-Options', 'nosniff');
      headers.set('Access-Control-Allow-Origin', '*');
      if (object.httpEtag) headers.set('ETag', object.httpEtag);

      return new Response(request.method === 'HEAD' ? null : object.body, {
        status: 200,
        headers,
      });
    }

    // Protected upload: POST /upload (or PUT /upload)
    if ((request.method === 'POST' || request.method === 'PUT') && path === '/upload') {
      if (!env.UPLOAD_SECRET) {
        return jsonResponse({ error: 'UPLOAD_SECRET is not configured on Worker' }, 500);
      }

      const providedSecret = request.headers.get('X-Upload-Secret') || '';
      if (!providedSecret || !timingSafeEqual(providedSecret, env.UPLOAD_SECRET)) {
        return jsonResponse({ error: 'Unauthorized' }, 401);
      }

      const key = (url.searchParams.get('key') || request.headers.get('X-File-Key') || '').trim();
      if (!SAFE_KEY_RE.test(key)) {
        return jsonResponse({ error: 'Invalid file key' }, 400);
      }

      const contentType = (request.headers.get('Content-Type') || '').split(';')[0].trim().toLowerCase();
      if (!ALLOWED_MIMES.has(contentType)) {
        return jsonResponse({ error: 'Unsupported image MIME type' }, 400);
      }

      const contentLength = Number(request.headers.get('Content-Length') || 0);
      if (contentLength > MAX_BYTES) {
        return jsonResponse({ error: 'File too large (max 5 MB)' }, 413);
      }

      const buffer = await request.arrayBuffer();
      if (buffer.byteLength === 0 || buffer.byteLength > MAX_BYTES) {
        return jsonResponse({ error: 'Invalid file size' }, 400);
      }

      const bytes = new Uint8Array(buffer);
      if (!hasValidImageMagicBytes(bytes, contentType)) {
        return jsonResponse({ error: 'Invalid image content' }, 400);
      }

      await env.BUCKET.put(key, buffer, {
        httpMetadata: {
          contentType,
          cacheControl: 'public, max-age=31536000, immutable',
        },
      });

      return jsonResponse({
        ok: true,
        key,
        url: `${url.origin}/media/${key}`,
      });
    }

    // Protected delete: DELETE /media/<key>
    if (request.method === 'DELETE' && path.startsWith('/media/')) {
      if (!env.UPLOAD_SECRET) {
        return jsonResponse({ error: 'UPLOAD_SECRET is not configured on Worker' }, 500);
      }
      const providedSecret = request.headers.get('X-Upload-Secret') || '';
      if (!providedSecret || !timingSafeEqual(providedSecret, env.UPLOAD_SECRET)) {
        return jsonResponse({ error: 'Unauthorized' }, 401);
      }
      const key = path.slice(7);
      if (!SAFE_KEY_RE.test(key)) {
        return jsonResponse({ error: 'Invalid file key' }, 400);
      }
      await env.BUCKET.delete(key);
      return jsonResponse({ ok: true, deleted: key });
    }

    return jsonResponse({ error: 'Method or route not allowed' }, 405);
  },
};

import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import sharp from 'sharp';
import { GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { createClient } from '@supabase/supabase-js';

const PORT = 3000;
const HOST = '0.0.0.0';
const UPLOADS_DIR = path.resolve(process.cwd(), 'uploads');
const SAFE_KEY_RE = /^thumb-[a-f0-9-]+\.(png|jpg|jpeg|webp|gif)$/;

const EXT_TO_MIME: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
};

const MIME_TO_EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
};

function normalizeR2Endpoint(raw?: string): string {
  const fallback = 'https://bfc6d47319b2d835deb0ad9250147087.r2.cloudflarestorage.com';
  if (!raw || !raw.trim()) return fallback;
  try {
    return new URL(raw.trim()).origin;
  } catch {
    return fallback;
  }
}

function normalizeWorkerUrl(raw?: string): string {
  if (!raw || !raw.trim()) return '';
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return '';
    return parsed.origin;
  } catch {
    return '';
  }
}

const R2_WORKER_URL = normalizeWorkerUrl(process.env.R2_WORKER_URL);
const R2_WORKER_SECRET = (process.env.R2_WORKER_SECRET || '').trim();

const R2_ENDPOINT = normalizeR2Endpoint(process.env.R2_ENDPOINT);
const R2_BUCKET = (process.env.R2_BUCKET || 'hacksekker').trim();
const R2_ACCESS_KEY_ID = (process.env.R2_ACCESS_KEY_ID || '').trim();
const R2_SECRET_ACCESS_KEY = (process.env.R2_SECRET_ACCESS_KEY || '').trim();
const R2_PUBLIC_URL = (process.env.R2_PUBLIC_URL || '').trim().replace(/\/+$/, '');

const r2Client =
  R2_ACCESS_KEY_ID && R2_SECRET_ACCESS_KEY
    ? new S3Client({
        region: 'auto',
        endpoint: R2_ENDPOINT,
        forcePathStyle: true,
        credentials: {
          accessKeyId: R2_ACCESS_KEY_ID,
          secretAccessKey: R2_SECRET_ACCESS_KEY,
        },
      })
    : null;

const SUPABASE_URL = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
const SUPABASE_ANON_KEY = (
  process.env.SUPABASE_ANON_KEY ||
  process.env.VITE_SUPABASE_ANON_KEY ||
  ''
).trim();
const hasRealSupabase =
  SUPABASE_URL.startsWith('http') && SUPABASE_ANON_KEY.length > 10;

function detectImageExtension(buffer: Buffer, mimeType: string): string | null {
  if (buffer.length < 12) return null;

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47
  ) {
    return mimeType === 'image/png' ? 'png' : null;
  }

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return mimeType === 'image/jpeg' ? 'jpg' : null;
  }

  // GIF: GIF87a / GIF89a
  const gifHead = buffer.subarray(0, 4).toString('ascii');
  if (gifHead === 'GIF8') {
    return mimeType === 'image/gif' ? 'gif' : null;
  }

  // WEBP: RIFF....WEBP
  const riff = buffer.subarray(0, 4).toString('ascii');
  const webp = buffer.subarray(8, 12).toString('ascii');
  if (riff === 'RIFF' && webp === 'WEBP') {
    return mimeType === 'image/webp' ? 'webp' : null;
  }

  return null;
}

async function requireAdminAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }

  if (!hasRealSupabase) {
    if (token !== 'mock-token') {
      res.status(401).json({ error: 'Invalid preview session token' });
      return;
    }
    next();
    return;
  }

  try {
    const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      global: { headers: { Authorization: `Bearer ${token}` } },
    });
    const {
      data: { user },
      error: authErr,
    } = await supabase.auth.getUser(token);

    if (authErr || !user) {
      res.status(401).json({ error: 'Invalid or expired session' });
      return;
    }

    const { data: profile, error: profileErr } = await supabase
      .from('users')
      .select('role')
      .eq('id', user.id)
      .single();

    if (profileErr || profile?.role !== 'admin') {
      res.status(403).json({ error: 'Admin access required' });
      return;
    }

    next();
  } catch {
    res.status(500).json({ error: 'Authentication verification failed' });
  }
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 10 * 1024 * 1024, // 10 MB max input before WebP compression
    files: 1,
  },
  fileFilter: (_req, file, cb) => {
    if (!MIME_TO_EXT[file.mimetype]) {
      cb(new Error('Only PNG, JPG, WEBP, and GIF images are allowed'));
      return;
    }
    cb(null, true);
  },
});

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/app-update', (_req, res) => {
    const versionCode = Number.parseInt(process.env.ANDROID_LATEST_VERSION_CODE || '0', 10) || 0;
    const versionName = (process.env.ANDROID_LATEST_VERSION_NAME || '').trim();
    const rawApkUrl = (process.env.ANDROID_LATEST_APK_URL || '').trim();
    const apkUrl = rawApkUrl.startsWith('https://') ? rawApkUrl : '';
    const changelog = (process.env.ANDROID_UPDATE_CHANGELOG || '').trim();
    res.json({ versionCode, versionName, apkUrl, changelog });
  });

  app.get('/api/storage-status', requireAdminAuth, (_req, res) => {
    const workerReady = Boolean(R2_WORKER_URL && R2_WORKER_SECRET);
    const mode = workerReady ? 'worker' : r2Client ? 'r2' : 'local';
    res.json({
      configured: Boolean(workerReady || r2Client),
      mode,
      bucket: R2_BUCKET,
      endpoint: workerReady ? R2_WORKER_URL : R2_ENDPOINT,
      hasPublicUrl: Boolean(workerReady || R2_PUBLIC_URL),
    });
  });

  app.post(
    '/api/upload-thumbnail',
    requireAdminAuth,
    (req, res, next) => {
      upload.single('file')(req, res, (err: unknown) => {
        if (err) {
          const message = err instanceof Error ? err.message : 'Upload failed';
          res.status(400).json({ error: message });
          return;
        }
        next();
      });
    },
    async (req, res) => {
      if (!req.file) {
        res.status(400).json({ error: 'No image file provided' });
        return;
      }

      const detectedExt = detectImageExtension(req.file.buffer, req.file.mimetype);
      if (!detectedExt) {
        res.status(400).json({ error: 'Invalid or corrupted image file' });
        return;
      }

      let webpBuffer: Buffer;
      try {
        webpBuffer = await sharp(req.file.buffer, {
          animated: detectedExt === 'gif' || detectedExt === 'webp',
          limitInputPixels: 40_000_000,
        })
          .rotate()
          .resize({
            width: 1600,
            height: 1600,
            fit: 'inside',
            withoutEnlargement: true,
          })
          .webp({ quality: 82, effort: 4 })
          .toBuffer();
      } catch (err) {
        console.error('WebP image processing failed:', err);
        res.status(400).json({ error: 'Unable to process image to WebP' });
        return;
      }

      if (!webpBuffer.length || webpBuffer.length > 5 * 1024 * 1024) {
        res.status(400).json({ error: 'Processed WebP image exceeds 5 MB limit' });
        return;
      }

      const key = `thumb-${crypto.randomUUID()}.webp`;
      const contentType = 'image/webp';
      const sizeMeta = {
        format: 'webp',
        originalBytes: req.file.size,
        processedBytes: webpBuffer.length,
      };

      // Priority 1: Cloudflare Worker bound directly to R2 bucket ("hacksekker")
      if (R2_WORKER_URL) {
        if (!R2_WORKER_SECRET) {
          res.status(500).json({ error: 'R2_WORKER_SECRET is required when R2_WORKER_URL is configured' });
          return;
        }
        try {
          const workerRes = await fetch(`${R2_WORKER_URL}/upload?key=${encodeURIComponent(key)}`, {
            method: 'POST',
            headers: {
              'Content-Type': contentType,
              'X-File-Key': key,
              'X-Upload-Secret': R2_WORKER_SECRET,
            },
            body: new Uint8Array(webpBuffer),
          });
          const workerJson = (await workerRes.json().catch(() => ({}))) as {
            url?: string;
            error?: string;
          };
          if (!workerRes.ok || !workerJson.url) {
            throw new Error(workerJson.error || `Worker returned ${workerRes.status}`);
          }
          res.json({ url: workerJson.url, key, storage: 'worker', ...sizeMeta });
          return;
        } catch (err) {
          console.error('Cloudflare Worker R2 upload failed:', err);
          res.status(502).json({ error: 'Failed to upload image via Cloudflare Worker' });
          return;
        }
      }

      // Priority 2: Direct R2 S3 API
      if (r2Client) {
        try {
          await r2Client.send(
            new PutObjectCommand({
              Bucket: R2_BUCKET,
              Key: key,
              Body: webpBuffer,
              ContentType: contentType,
              CacheControl: 'public, max-age=31536000, immutable',
            })
          );

          const url = R2_PUBLIC_URL ? `${R2_PUBLIC_URL}/${key}` : `/api/media/${key}`;
          res.json({ url, key, storage: 'r2', ...sizeMeta });
          return;
        } catch (err) {
          console.error('Cloudflare R2 upload failed:', err);
          res.status(502).json({ error: 'Failed to upload image to Cloudflare R2' });
          return;
        }
      }

      // Local fallback when R2 credentials are not yet configured in environment secrets
      try {
        await fs.promises.mkdir(UPLOADS_DIR, { recursive: true });
        const targetPath = path.resolve(UPLOADS_DIR, key);
        if (!targetPath.startsWith(UPLOADS_DIR + path.sep)) {
          res.status(400).json({ error: 'Invalid file destination' });
          return;
        }
        await fs.promises.writeFile(targetPath, webpBuffer);
        res.json({ url: `/api/media/${key}`, key, storage: 'local', ...sizeMeta });
      } catch (err) {
        console.error('Local thumbnail fallback write failed:', err);
        res.status(500).json({ error: 'Failed to save uploaded image' });
      }
    }
  );

  app.get('/api/media/:key', async (req, res) => {
    const { key } = req.params;
    if (!SAFE_KEY_RE.test(key)) {
      res.status(400).json({ error: 'Invalid media key' });
      return;
    }

    const ext = path.extname(key).slice(1).toLowerCase();
    const contentType = EXT_TO_MIME[ext] || 'application/octet-stream';

    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Type', contentType);
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');

    const localPath = path.resolve(UPLOADS_DIR, key);
    if (localPath.startsWith(UPLOADS_DIR + path.sep) && fs.existsSync(localPath)) {
      res.sendFile(localPath);
      return;
    }

    if (r2Client) {
      try {
        const obj = await r2Client.send(
          new GetObjectCommand({
            Bucket: R2_BUCKET,
            Key: key,
          })
        );
        if (!obj.Body) {
          res.status(404).json({ error: 'Image not found' });
          return;
        }
        const bytes = await obj.Body.transformToByteArray();
        res.send(Buffer.from(bytes));
        return;
      } catch {
        res.status(404).json({ error: 'Image not found' });
        return;
      }
    }

    res.status(404).json({ error: 'Image not found' });
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  app.listen(PORT, HOST, () => {
    console.log(`Server listening on http://${HOST}:${PORT}`);
  });
}

startServer();

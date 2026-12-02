import { randomInt, randomUUID } from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { env } from '../config/env';
import { requireAuth, requirePatientOnly } from '../middleware/auth';
import { getStore } from '../store/sqliteStore';

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O/1/I
const CODE_LENGTH = 8;
const TICKET_TTL_MS = 10 * 60 * 1000;
const MAX_IMAGE_BASE64 = 5_600_000;

const ALLOWED_IMAGE_MIMES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
]);

const UploadBodySchema = z.object({
  imageBase64: z.string().min(1).max(MAX_IMAGE_BASE64),
  mimeType: z.string().trim().min(3).max(80).default('image/jpeg'),
  fileName: z.string().trim().max(160).optional(),
});

function generateUploadCode(): string {
  let code = '';
  for (let i = 0; i < CODE_LENGTH; i += 1) {
    code += CODE_ALPHABET[randomInt(0, CODE_ALPHABET.length)];
  }
  return code;
}

function uniqueUploadCode(): string {
  const store = getStore();
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const code = generateUploadCode();
    if (!store.getPendingPhotoUploadByTicketOrCode(code)) return code;
  }
  return `${generateUploadCode()}${generateUploadCode().slice(0, 2)}`;
}

function publicBaseUrl(req: { protocol: string; get(name: string): string | undefined }): string {
  if (env.publicApiBaseUrl) return env.publicApiBaseUrl;
  return `${req.protocol}://${req.get('host') ?? 'localhost:3000'}`;
}

function previewLabel(mime: string | undefined, base64: string | undefined): string | undefined {
  if (!base64) return undefined;
  const bytes = Math.floor((base64.length * 3) / 4);
  return `${mime || 'image'} · ${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Authenticated companion ticket routes, mounted at `/api/ai`. */
export function createPhotoTicketRouter(): Router {
  const router = Router();
  router.use(requireAuth);

  router.post('/:userId/chat/upload-ticket', requirePatientOnly, (req, res) => {
    const { userId } = req.params;
    const store = getStore();
    const profile = store.getProfile(userId);
    if (!profile) {
      res.status(404).json({ error: 'Patient profile not found' });
      return;
    }

    const ticket = randomUUID();
    const code = uniqueUploadCode();
    const expiresAt = new Date(Date.now() + TICKET_TTL_MS).toISOString();
    store.createPendingPhotoUpload({ userId, uploadTicket: ticket, uploadCode: code, expiresAt });

    res.status(201).json({
      ticket,
      code,
      uploadUrl: `${publicBaseUrl(req)}/upload/${code}`,
      expiresAt,
    });
  });

  router.get(
    '/:userId/chat/upload-ticket/:ticketOrCode',
    requirePatientOnly,
    (req, res) => {
      const { userId, ticketOrCode } = req.params;
      const store = getStore();
      let record = store.getPendingPhotoUploadForUser(userId, ticketOrCode);
      if (!record) {
        res.status(404).json({ error: 'Upload ticket not found' });
        return;
      }

      if (record.status === 'pending' && new Date(record.expiresAt).getTime() <= Date.now()) {
        store.markPhotoUploadExpired(record.uploadTicket);
        record = store.getPendingPhotoUploadForUser(userId, ticketOrCode) ?? record;
      }

      res.json({
        ticket: record.uploadTicket,
        code: record.uploadCode,
        status: record.status,
        expiresAt: record.expiresAt,
        ...(record.imageBase64
          ? { imagePreviewLabel: previewLabel(record.imageMimeType, record.imageBase64) }
          : {}),
      });
    }
  );

  router.post(
    '/:userId/chat/upload-ticket/:ticketOrCode/consume',
    requirePatientOnly,
    (req, res) => {
      const { userId, ticketOrCode } = req.params;
      const store = getStore();
      const record = store.getPendingPhotoUploadForUser(userId, ticketOrCode);
      if (!record) {
        res.status(404).json({ error: 'Upload ticket not found' });
        return;
      }
      if (record.status === 'consumed') {
        res.status(410).json({ error: 'This upload has already been used' });
        return;
      }
      if (record.status === 'expired') {
        res.status(410).json({ error: 'This upload has expired' });
        return;
      }
      if (record.status !== 'ready') {
        res.status(409).json({ error: 'No photo has been uploaded yet', status: record.status });
        return;
      }

      const consumed = store.consumeReadyPhotoUpload(record.uploadTicket);
      if (!consumed || !consumed.imageBase64) {
        res.status(410).json({ error: 'This upload is no longer available' });
        return;
      }

      res.json({
        imageBase64: consumed.imageBase64,
        imageMimeType: consumed.imageMimeType || 'image/jpeg',
        ...(consumed.fileName ? { fileName: consumed.fileName } : {}),
        imagePreviewLabel: previewLabel(consumed.imageMimeType, consumed.imageBase64),
      });
    }
  );

  return router;
}

/** Public phone-browser upload routes, mounted at the app root. */
export function createPublicPhotoUploadRouter(): Router {
  const router = Router();

  router.get('/upload/:code', (req, res) => {
    const code = String(req.params.code || '').toUpperCase();
    res.setHeader('Cache-Control', 'no-store');
    res.type('html').send(`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>DHT — Upload Health Photo</title>
<style>
  :root { color-scheme: light; }
  body { margin:0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; background:#F5F7F6; color:#0F172A; }
  main { max-width: 420px; margin: 0 auto; padding: 32px 20px 48px; }
  .card { background:#fff; border:1px solid #E6ECE8; border-radius:20px; padding:20px; box-shadow:0 2px 8px rgba(15,23,42,.04); }
  h1 { font-size:18px; margin:0 0 6px; color:#15803D; }
  p { font-size:13px; line-height:1.55; color:#475569; margin:0 0 14px; }
  .code { letter-spacing:.24em; font-size:20px; font-weight:700; color:#0F172A; background:#ECFDF3; border-radius:12px; padding:10px 14px; text-align:center; margin-bottom:14px; }
  input[type=file] { width:100%; box-sizing:border-box; padding:12px; border:1px dashed #86EFAC; border-radius:12px; background:#F8FCF9; font-size:13px; }
  button { width:100%; margin-top:14px; padding:12px; border:0; border-radius:12px; background:#15803D; color:#fff; font-size:14px; font-weight:700; }
  button:disabled { opacity:.55; }
  #status { margin-top:14px; font-size:12px; font-weight:600; color:#475569; min-height:18px; }
  .ok { color:#15803D; } .err { color:#B91C1C; }
</style>
</head>
<body data-code="${escapeHtml(code)}">
<main>
  <div class="card">
    <h1>Upload a health photo</h1>
    <p>Take a clear photo of your blood pressure monitor, glucose meter, or meal. It will be sent to the DHT app on your phone.</p>
    <div class="code">${escapeHtml(code)}</div>
    <input id="photo" type="file" accept="image/*" capture="environment" />
    <button id="send" type="button">Send photo</button>
    <div id="status" role="status"></div>
  </div>
</main>
<script src="/api/ai/photo-upload/client.js"></script>
</body>
</html>`);
  });

  router.get('/api/ai/photo-upload/client.js', (_req, res) => {
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.type('application/javascript').send(`(function () {
  var code = document.body.getAttribute('data-code') || '';
  var input = document.getElementById('photo');
  var button = document.getElementById('send');
  var status = document.getElementById('status');
  function setStatus(text, kind) {
    if (!status) return;
    status.textContent = text;
    status.className = kind || '';
  }
  function readFile(file, done) {
    var reader = new FileReader();
    reader.onload = function () { done(String(reader.result || '')); };
    reader.onerror = function () { done(''); };
    reader.readAsDataURL(file);
  }
  if (button && input) {
    button.addEventListener('click', function () {
      var file = input.files && input.files[0];
      if (!file) { setStatus('Choose a photo first.', 'err'); return; }
      if (file.size > 4 * 1024 * 1024) { setStatus('Photo is larger than 4 MB.', 'err'); return; }
      button.disabled = true;
      setStatus('Uploading...');
      readFile(file, function (dataUrl) {
        var comma = dataUrl.indexOf(',');
        var base64 = comma >= 0 ? dataUrl.slice(comma + 1) : '';
        if (!base64) { setStatus('Could not read the photo.', 'err'); button.disabled = false; return; }
        fetch('/api/ai/photo-upload/' + encodeURIComponent(code), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            imageBase64: base64,
            mimeType: file.type || 'image/jpeg',
            fileName: file.name || 'photo.jpg'
          })
        }).then(function (res) {
          return res.json().catch(function () { return {}; }).then(function (body) {
            return { ok: res.ok, body: body };
          });
        }).then(function (result) {
          if (result.ok) {
            setStatus('Photo sent. You can close this page.', 'ok');
          } else {
            setStatus((result.body && result.body.error) || 'Upload failed.', 'err');
            button.disabled = false;
          }
        }).catch(function () {
          setStatus('Network error. Try again.', 'err');
          button.disabled = false;
        });
      });
    });
  }
})();`);
  });

  router.post('/api/ai/photo-upload/:code', (req, res) => {
    const code = String(req.params.code || '').trim().toUpperCase();
    const store = getStore();
    const record = store.getPendingPhotoUploadByTicketOrCode(code);
    if (!record) {
      res.status(404).json({ error: 'Upload link not found' });
      return;
    }
    if (record.status === 'consumed') {
      res.status(410).json({ error: 'This upload link has already been used' });
      return;
    }
    if (
      record.status === 'expired' ||
      (record.status === 'pending' && new Date(record.expiresAt).getTime() <= Date.now())
    ) {
      store.markPhotoUploadExpired(record.uploadTicket);
      res.status(410).json({ error: 'This upload link has expired' });
      return;
    }

    const parsed = UploadBodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.flatten() });
      return;
    }
    if (!ALLOWED_IMAGE_MIMES.has(parsed.data.mimeType)) {
      res.status(400).json({ error: 'Unsupported image type' });
      return;
    }

    const saved = store.saveUploadedPhotoForTicket(record.uploadTicket, {
      imageBase64: parsed.data.imageBase64,
      imageMimeType: parsed.data.mimeType,
      fileName: parsed.data.fileName,
    });
    if (!saved) {
      res.status(410).json({ error: 'This upload link is no longer available' });
      return;
    }

    res.status(201).json({ uploaded: true, status: saved.status });
  });

  return router;
}

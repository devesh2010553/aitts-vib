const cloudinary = require('cloudinary').v2;

/**
 * Central Cloudinary config. Supports either:
 *   CLOUDINARY_URL=cloudinary://<key>:<secret>@<cloud_name>   (Cloudinary's own format — the SDK reads this env var automatically)
 * or the three separate vars:
 *   CLOUDINARY_CLOUD_NAME / CLOUDINARY_API_KEY / CLOUDINARY_API_SECRET
 * See CLOUDINARY_SETUP.md for exact steps.
 */
const configured = !!(
  process.env.CLOUDINARY_URL ||
  (process.env.CLOUDINARY_CLOUD_NAME && process.env.CLOUDINARY_API_KEY && process.env.CLOUDINARY_API_SECRET)
);

if (configured && !process.env.CLOUDINARY_URL) {
  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
    secure: true,
  });
}
if (!configured) {
  console.warn('[CLOUDINARY] Not configured (CLOUDINARY_URL or CLOUDINARY_CLOUD_NAME/API_KEY/API_SECRET missing) — image uploads will stay as inline base64 until this is set. See CLOUDINARY_SETUP.md.');
}

/**
 * Uploads a base64 data-URI ("data:image/png;base64,...") to Cloudinary and
 * returns the resulting secure_url. Anything that is NOT a base64 data-URI
 * (already a URL, empty string, undefined) is returned unchanged — this
 * makes the function safe to call unconditionally on every image field,
 * whether it's a brand-new upload from the admin UI or an already-migrated
 * Cloudinary URL from a previous save.
 */
async function uploadIfBase64(value, folder) {
  if (!value || typeof value !== 'string' || !value.startsWith('data:')) return value;
  if (!configured) return value; // no credentials yet — leave as base64, don't crash the save
  const r = await cloudinary.uploader.upload(value, {
    folder: folder || 'aiits',
    resource_type: 'image',
    // Keeps payload/storage sane — question images don't need to be huge;
    // this caps the longest edge without visibly degrading exam readability.
    transformation: [{ width: 1600, height: 1600, crop: 'limit', quality: 'auto:good' }],
  });
  return r.secure_url;
}

/**
 * Uploads an image that may be EITHER a full data-URI ("data:image/png;base64,...")
 * OR a bare base64 string with no prefix. The AI PDF import pipeline
 * (utils/pdfExtract.js, utils/importQueue.js) produces bare base64 — sharp and
 * pdf extraction both hand back `buf.toString('base64')` — so uploadIfBase64()
 * silently passed those straight through and they ended up inline in Mongo.
 *
 * Returns a Cloudinary URL when configured. When it isn't, returns a proper
 * `data:image/png;base64,...` URI rather than the bare string, because every
 * renderer in this app assigns the value straight to `img.src` (see
 * frontend/index.html `im.src=q.questionImage`) — a bare base64 string is a
 * broken image there.
 */
async function uploadImageBase64(value, folder) {
  if (!value || typeof value !== 'string') return value;
  if (/^https?:\/\//i.test(value)) return value;            // already a URL
  const dataUri = value.startsWith('data:') ? value : `data:image/png;base64,${value}`;
  if (!configured) return dataUri;
  try {
    const r = await cloudinary.uploader.upload(dataUri, {
      folder: folder || 'aiits/imports',
      resource_type: 'image',
      transformation: [{ width: 1600, height: 1600, crop: 'limit', quality: 'auto:good' }],
    });
    return r.secure_url;
  } catch (e) {
    console.error('[CLOUDINARY] Image upload failed, keeping inline data URI:', e.message);
    return dataUri; // never fail the import over an asset upload
  }
}

/**
 * Uploads a non-image file (the original PDF) as a Cloudinary `raw` resource.
 * Returns null when Cloudinary isn't configured so the caller can fall back to
 * the old base64-in-Mongo path instead of losing the upload.
 */
const importFolder = 'aiits/imports/pdf';
function isTestImport(publicId) {
  return typeof publicId === 'string' && publicId.startsWith(importFolder + '/');
}

async function uploadRawBuffer(buffer, fileName, folder = importFolder) {
  if (!configured) return null;
  return new Promise((resolve) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder,
        resource_type: 'raw',
        public_id: (fileName || 'document.pdf').replace(/[^\w.\-]/g, '_'),
        use_filename: true,
        unique_filename: true,
        // Study documents use public delivery. Original
        // test papers require an admin-authorized download.
        type: folder === importFolder ? 'authenticated' : 'upload',
      },
      (err, result) => {
        if (err) { console.error('[CLOUDINARY] PDF upload failed, falling back to base64:', err.message); return resolve(null); }
        // Keep only an unsigned locator in MongoDB, never a reusable signature.
        const url = folder === importFolder
          ? result.secure_url.replace(/(\/raw\/authenticated\/)s--[^/]+--\//, '$1')
          : result.secure_url;
        resolve({ url, publicId: result.public_id });
      }
    );
    stream.end(buffer);
  });
}

// Use the ID rather than the stored URL to handle imports moved from
// public to authenticated delivery without rewriting their MongoDB records.
function signedRawUrl(publicId) {
  return cloudinary.utils.private_download_url(publicId, '', {
    resource_type: 'raw',
    type: isTestImport(publicId) ? 'authenticated' : 'upload',
    expires_at: Math.floor(Date.now() / 1000) + 600,
  });
}

async function fetchRawBuffer(url, publicId) {
  const restricted = isTestImport(publicId);
  if (restricted && !configured) throw new Error('Cloudinary is required to retrieve this test PDF.');
  let res = await fetch(restricted ? signedRawUrl(publicId) : url);
  if (!restricted && (res.status === 401 || res.status === 403) && publicId && configured) {
    res = await fetch(signedRawUrl(publicId));
  }
  if (!res.ok) throw new Error(`Could not fetch stored PDF (${res.status})`);
  return Buffer.from(await res.arrayBuffer());
}

/**
 * Uploads a raw image Buffer (e.g. a phone photo of a question-paper page)
 * as a real Cloudinary `image` resource — distinct from uploadRawBuffer
 * (which uses resource_type:'raw' for non-image files like the original
 * PDF). Image delivery isn't subject to the PDF/ZIP delivery restriction
 * that made uploadRawBuffer/fetchRawBuffer need a signed-URL fallback, so
 * this stays plain. Returns null (caller falls back to base64) if
 * Cloudinary isn't configured.
 */
async function uploadSourceImageBuffer(buffer, fileName, folder) {
  if (!configured) return null;
  return new Promise((resolve) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder: folder || 'aiits/imports/source-images',
        resource_type: 'image',
        public_id: (fileName || 'page').replace(/[^\w.\-]/g, '_'),
        use_filename: true,
        unique_filename: true,
      },
      (err, result) => {
        if (err) { console.error('[CLOUDINARY] Source image upload failed, falling back to base64:', err.message); return resolve(null); }
        resolve({ url: result.secure_url, publicId: result.public_id });
      }
    );
    stream.end(buffer);
  });
}

/** Pulls a previously uploaded source-image resource back down as a Buffer. */
async function fetchImageBuffer(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Could not fetch stored image (${res.status})`);
  return Buffer.from(await res.arrayBuffer());
}

/** Uploads a raw Buffer (e.g. from multer memoryStorage) — used for ad images. */
function uploadBuffer(buffer, folder) {
  return new Promise((resolve, reject) => {
    if (!configured) return reject(new Error('Cloudinary is not configured — set CLOUDINARY_URL or CLOUDINARY_CLOUD_NAME/API_KEY/API_SECRET (see CLOUDINARY_SETUP.md)'));
    const stream = cloudinary.uploader.upload_stream(
      { folder: folder || 'aiits', resource_type: 'image', transformation: [{ width: 1920, height: 1920, crop: 'limit', quality: 'auto:good' }] },
      (err, result) => (err ? reject(err) : resolve(result.secure_url))
    );
    stream.end(buffer);
  });
}

/** Recursively uploads every base64 questionImage/option.imageData in a test's
 *  question list, mutating nothing — returns a NEW questions array. Call this
 *  once, right before Test.create()/Test.update(), on req.body.questions. */
async function uploadTestImages(questions) {
  if (!Array.isArray(questions)) return questions;
  return Promise.all(questions.map(async (q) => {
    const questionImage = await uploadIfBase64(q.questionImage, 'aiits/questions');
    const options = await Promise.all((q.options || []).map(async (o) => ({
      ...o,
      imageData: await uploadIfBase64(o.imageData, 'aiits/questions'),
    })));
    return { ...q, questionImage, options };
  }));
}

module.exports = {
  configured,
  uploadIfBase64,
  uploadImageBase64,
  uploadRawBuffer,
  fetchRawBuffer,
  signedRawUrl,
  uploadSourceImageBuffer,
  fetchImageBuffer,
  uploadBuffer,
  uploadTestImages,
};

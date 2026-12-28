const router = require('express').Router();
const { randomUUID } = require('node:crypto');
const multer = require('multer');
const { authenticateAdmin, authenticateStudentOrAdmin } = require('../middleware/auth');
const Document = require('../models/StudyDocument');
const storage = require('../utils/cloudinary');

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 1, fields: 6, fieldSize: 2048, parts: 8 }
}).single('pdf');
const fields = 'title placement pinned url bytes createdAt';
const order = { pinned: -1, createdAt: -1 };
let cached;

// Coalesce simultaneous opens. Replacing the entry on write also invalidates
// any read still in flight, without letting it repopulate the cache.
function published() {
  if (!cached || cached.until <= Date.now()) {
    const entry = { until: Date.now() + 45000 };
    entry.data = Document.find({ published: true }, fields).sort(order).lean().exec().catch(err => {
      if (cached === entry) cached = null;
      throw err;
    });
    cached = entry;
  }
  return cached.data;
}

function fail(res, error) {
  if (error.code === 11000) return res.status(409).json({ error:'This PDF is already listed. Edit its placement instead.' });
  console.error('[Documents]', error.name, error.code || '');
  res.status(503).json({ error:'The document library is unavailable. Please try again.' });
}

router.get('/', authenticateStudentOrAdmin, async (req,res) => {
  try {
    res.set('Cache-Control','private, no-cache');
    res.json(await published());
  } catch (e) { fail(res,e); }
});

router.use('/admin', authenticateAdmin, (req,res,next) => {
  res.set('Cache-Control','no-store');
  next();
});
router.get('/admin', async (req,res) => {
  try {
    res.json(await Document.find({}, fields + ' published').sort(order).lean());
  } catch (e) { fail(res,e); }
});

function metadata(body) {
  const title = typeof body.title === 'string' ? body.title.trim() : '';
  if (!title || title.length > 140 || !['cbse','resources','both'].includes(body.placement)) return null;
  const result = { title, placement: body.placement };
  for (const key of ['pinned','published']) {
    const value = body[key];
    if (![true,false,'true','false'].includes(value)) return null;
    result[key] = value === true || value === 'true';
  }
  return result;
}

// Accept existing Cloudinary delivery links without fetching or duplicating the file.
function existingPdf(raw) {
  if (typeof raw !== 'string' || raw.length > 2048) return null;
  try {
    const url = new URL(raw.trim());
    if (url.origin === 'https://res.cloudinary.com' && !url.username && !url.password &&
        /^\/[^/]+\/(?:image|raw)\/upload\/.+\.pdf$/i.test(url.pathname)) {
      url.hash = '';
      return url.href;
    }
  } catch {}
  return null;
}

router.post('/admin', (req,res,next) => {
  if (!req.is('multipart/form-data')) return res.status(415).json({error:'Use the PDF upload form.'});
  upload(req,res,err => {
    if (err) return res.status(400).json({error:err.code === 'LIMIT_FILE_SIZE'
      ? 'PDF exceeds 10 MB. Upload it to Cloudinary and use its original URL.' : 'Check the file and upload fields.'});
    next();
  });
}, async (req,res) => {
  const data = metadata(req.body);
  if (!data) return res.status(400).json({ error:'Enter a document name and choose where it should appear.' });
  const file = req.file;
  if (!!file === !!req.body.url) return res.status(400).json({ error:'Choose one PDF or one Cloudinary URL.' });
  if (file) {
    if (!/\.pdf$/i.test(file.originalname) || !file.buffer.subarray(0,5).equals(Buffer.from('%PDF-')) ||
        !file.buffer.subarray(-2048).includes('%%EOF')) {
      return res.status(400).json({error:'Select a complete PDF file.'});
    }
    if (!storage.configured) return res.status(503).json({error:'Configure Cloudinary for uploads or use an existing Cloudinary PDF URL.'});
    let asset;
    try {
      asset = await storage.uploadRawBuffer(file.buffer, randomUUID() + '.pdf', 'aitts/documents');
    } catch { /* Report a safe, actionable error to the admin. */ }
    if (!asset?.url || !asset.publicId) return res.status(502).json({error:'Cloudinary could not save this PDF. Check the upload limit and Cloudinary settings.'});
    Object.assign(data, {url:asset.url, publicId:asset.publicId, bytes:file.size});
  } else {
    data.url = existingPdf(req.body.url);
    if (!data.url) return res.status(400).json({error:'Use Copy URL → Original for a public Cloudinary PDF.'});
  }
  try {
    const doc = await Document.create(data);
    cached = null;
    res.status(201).json(doc);
  } catch (e) {
    // Keep the asset recoverable if a database write fails or times out.
    if (data.publicId) return res.status(503).json({
      error:'Cloudinary saved the PDF. Check the list before retrying with its link.', url:data.url
    });
    fail(res,e);
  }
});

router.patch('/admin/:id', async (req,res) => {
  const data = metadata(req.body || {});
  if (!data || !/^[a-f\d]{24}$/i.test(req.params.id)) {
    return res.status(400).json({error:'Check the document name and display settings.'});
  }
  try {
    const doc = await Document.findByIdAndUpdate(req.params.id, { $set:data }, {new:true, runValidators:true});
    if (!doc) return res.status(404).json({error:'Document not found.'});
    cached = null;
    res.json(doc);
  } catch (e) { fail(res,e); }
});

module.exports = router;

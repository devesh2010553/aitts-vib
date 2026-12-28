const express          = require('express');
const router           = express.Router();
const webpush          = require('web-push');
const PushSubscription = require('../models/PushSubscription');
const CheatingLog      = require('../models/CheatingLog');
const Announcement = require('../models/Announcement');
const { authenticateStudent, authenticateAdmin, authenticateStudentOrAdmin } = require('../middleware/auth');

if (process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) {
  webpush.setVapidDetails('mailto:'+(process.env.ADMIN_EMAIL||'admin@aiits.com'), process.env.VAPID_PUBLIC_KEY, process.env.VAPID_PRIVATE_KEY);
}

router.get('/vapid-public-key', (req,res) => res.json({ publicKey: process.env.VAPID_PUBLIC_KEY||'' }));

router.post('/subscribe', authenticateStudent, async (req,res) => {
  try {
    const { subscription } = req.body;
    if (!subscription||!subscription.endpoint) return res.status(400).json({ error:'Invalid subscription' });
    await PushSubscription.findOneAndUpdate({ endpoint:subscription.endpoint }, { endpoint:subscription.endpoint, keys:subscription.keys, userId:req.user._id }, { upsert:true, new:true });
    res.json({ success:true });
  } catch(err) { res.status(500).json({ error:err.message }); }
});

// Keep one history entry per post. Retrying a submission reuses its request ID.
// A resend claims the existing entry and only changes the push status.
const pageSize = 30;
const isId = id => typeof id === 'string' && /^[a-f0-9]{24}$/i.test(id);
const pushEnabled = () => !!(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);
const leaseMs = 15 * 60 * 1000;
let firstPage;

function changed(req) {
  firstPage = null;
  // Only signal a refresh. Announcement contents require authentication.
  req.app.get('io')?.emit('announcements-changed');
}

function history(before, admin) {
  const fields = 'title body url createdAt' + (admin ? ' pushState lastAttempt sent failed' : '');
  const query = () => Announcement.find(before ? { _id:{ $lt:before } } : {}, fields)
    .sort({ _id:-1 }).limit(pageSize + 1).lean().exec();
  if (before || admin) return query();
  if (!firstPage || firstPage.until <= Date.now()) {
    const entry = { until:Date.now() + 30000 };
    entry.data = query().catch(err => {
      if (firstPage === entry) firstPage = null;
      throw err;
    });
    firstPage = entry;
  }
  return firstPage.data;
}

router.get('/announce', authenticateStudentOrAdmin, async (req,res) => {
  res.set('Cache-Control','private, no-store');
  const { before } = req.query;
  if (before !== undefined && !isId(before)) return res.status(400).json({error:'Invalid page.'});
  try {
    const rows = await history(before, !!req.admin);
    const items = rows.slice(0,pageSize);
    if (req.admin) {
      for (const item of items) {
        if (item.pushState === 'sending' && Date.now() - item.lastAttempt > leaseMs) item.pushState = 'failed';
      }
    }
    res.json({items, more:rows.length > pageSize});
  } catch { res.status(503).json({error:'Could not load announcements.'}); }
});

// Limit concurrent network calls and avoid holding the admin HTTP request open.
async function deliver(doc) {
  const message = {title:doc.title, body:doc.body, url:doc.url || '/#announcement', announcementId:doc.id};
  // Keep long multibyte text and links within a browser push payload.
  // The full text and link always remain available in the portal.
  if (Buffer.byteLength(JSON.stringify(message)) > 3900) {
    message.url = '/#announcement';
    message.body = Array.from(message.body).slice(0,180).join('') + '…';
  }
  const payload = JSON.stringify(message);
  const claim = {_id:doc._id, lastAttempt:doc.lastAttempt, pushState:'sending'};
  let sent = 0, failed = 0, pushState = 'sent';
  async function send(sub) {
    try {
      await webpush.sendNotification({endpoint:sub.endpoint, keys:sub.keys}, payload, {timeout:10000});
      sent++;
    } catch (e) {
      failed++;
      if (e.statusCode === 410 || e.statusCode === 404) {
        await PushSubscription.deleteOne({_id:sub._id}).catch(() => {});
      }
    }
  }
  try {
    const cursor = PushSubscription.find({},'endpoint keys').lean().cursor();
    await cursor.eachAsync(send, {parallel:8});
  } catch { pushState = 'failed'; }
  await Announcement.updateOne(claim, {$set:{pushState,sent,failed}});
}

function startPush(doc) {
  if (doc.pushState === 'sending') {
    deliver(doc).catch(() => console.error('[Announcements] Could not save push status', doc.id));
  }
}

router.post('/announce', authenticateAdmin, async (req,res) => {
  const {title,body,url,requestId} = req.body || {};
  if (typeof title !== 'string' || !title.trim() || title.length > 100 ||
      typeof body !== 'string' || !body.trim() || body.length > 500 ||
      (requestId !== undefined && (typeof requestId !== 'string' || !/^[a-z0-9-]{16,64}$/i.test(requestId)))) {
    return res.status(400).json({error:'Enter a title up to 100 characters and a message up to 500 characters.'});
  }
  let link = '';
  if (url) {
    try {
      const parsed = new URL(url);
      if (typeof url !== 'string' || parsed.protocol !== 'https:' || parsed.username || parsed.password ||
          parsed.href.length > 2048) throw new Error();
      link = parsed.href;
    } catch { return res.status(400).json({error:'Enter an HTTPS link or leave it blank.'}); }
  }
  try {
    const doc = await Announcement.create({title,body,url:link,requestId,
      pushState:pushEnabled() ? 'sending' : 'disabled', lastAttempt:new Date()});
    changed(req);
    startPush(doc);
    res.status(201).json({id:doc.id,pushState:doc.pushState});
  } catch (e) {
    if (e.code === 11000 && requestId) return res.status(409).json({error:'Already published. Check the history below.'});
    res.status(503).json({error:'Could not publish. Refresh the history before trying again.'});
  }
});

router.post('/announce/:id/resend', authenticateAdmin, async (req,res) => {
  if (!isId(req.params.id)) return res.status(400).json({error:'Invalid announcement.'});
  if (!pushEnabled()) return res.status(503).json({error:'Set both VAPID keys to enable browser push.'});
  try {
    const doc = await Announcement.findOneAndUpdate({
      _id:req.params.id, $or:[{pushState:{$ne:'sending'}},{lastAttempt:{$lt:new Date(Date.now()-leaseMs)}}]
    }, {$set:{pushState:'sending',lastAttempt:new Date(),sent:0,failed:0}}, {new:true});
    if (!doc) return res.status(409).json({error:'Already sending or cleared. Refresh the list.'});
    startPush(doc);
    res.status(202).json({id:doc.id,pushState:doc.pushState});
  } catch { res.status(503).json({error:'Could not resend the push.'}); }
});

router.delete('/announce', authenticateAdmin, async (req,res) => {
  const {ids,all,through} = req.body || {};
  let filter;
  if (all === true && isId(through) && ids === undefined) {
    // Keep messages published after the admin opened the list.
    filter = {_id:{$lte:through}};
  } else if (all === undefined && Array.isArray(ids) && ids.length && ids.every(isId)) {
    filter = {_id:{$in:ids}};
  } else return res.status(400).json({error:'Select announcements or confirm Clear all.'});
  try {
    const result = await Announcement.deleteMany(filter);
    changed(req);
    res.json({deleted:result.deletedCount});
  } catch { res.status(503).json({error:'Could not clear announcements.'}); }
});

router.post('/cheat-log', authenticateStudent, async (req,res) => {
  try {
    const { testId, testTitle, violations, autoSubmitted, details } = req.body;
    await CheatingLog.create({ userId:req.user._id, userName:req.user.name, userEmail:req.user.email, testId, testTitle, violations:violations||1, autoSubmitted:!!autoSubmitted, details });
    const io = req.app.get('io');
    if (io) io.to('admin-room').emit('cheat-alert', { name:req.user.name, email:req.user.email, violations, autoSubmitted, testTitle });
    res.json({ logged:true });
  } catch(err) { res.status(500).json({ error:err.message }); }
});

router.get('/cheat-logs', authenticateAdmin, async (req,res) => {
  try { res.json(await CheatingLog.find().sort({ createdAt:-1 }).limit(500)); }
  catch(err) { res.status(500).json({ error:err.message }); }
});



router.delete('/cheat-logs', authenticateAdmin, async (req,res) => {
  try {
    const { id } = req.query;
    if (id) {
      await CheatingLog.findByIdAndDelete(id);
      res.json({ message: 'Log deleted' });
    } else {
      const r = await CheatingLog.deleteMany({});
      res.json({ message: 'All cheat logs cleared', deleted: r.deletedCount });
    }
  } catch(err) { res.status(500).json({ error: err.message }); }
});
module.exports = router;

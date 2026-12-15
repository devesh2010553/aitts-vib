// Public, read-only notes. Prepare the representations once per process.
// Keep the allowlist explicit: never include the dashboard or user data.
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const { createHash } = require('node:crypto');

module.exports = function registerStudy(app, frontend) {
  for (const name of ['index.html', 'reader.js', 'style.css', 'chapters.json', 'structures.webp', 'dashboard.js', 'sw.js']) {
    const worker = name === 'sw.js';
    const file = worker ? name : 'study/' + name;
    const bytes = fs.readFileSync(path.join(frontend, file));
    const bodies = { identity: bytes };
    if (!name.endsWith('.webp')) {
      bodies.br = zlib.brotliCompressSync(bytes, {
        params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 9 }
      });
      bodies.gzip = zlib.gzipSync(bytes, { level: 9 });
    }
    const tag = 'W/"' + createHash('sha256').update(bytes).digest('hex') + '"';
    const urls = ['/' + file];
    if (name === 'index.html') urls.push('/aittsstudyhub');
    app.get(urls, (req, res) => {
      const encoding = bodies.br ? req.acceptsEncodings('br', 'gzip', 'identity') : 'identity';
      if (bodies.br) res.vary('Accept-Encoding');
      if (!encoding) return res.sendStatus(406);
      res.type(path.extname(name));
      res.set('ETag', tag);
      if (worker) res.set('Service-Worker-Allowed', '/');
      res.set('Cache-Control', worker ? 'no-cache' : 'public, max-age=120, no-transform');
      if (encoding !== 'identity') res.set('Content-Encoding', encoding);
      res.send(bodies[encoding]);
    });
  }
};

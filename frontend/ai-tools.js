/*!
 * AITTS student tools — loaded ON DEMAND (never on first paint, never when the
 * admin has switched the Tools tab off).
 *
 *  1. Ask AI report   — shows the server-generated analysis of a result.
 *  2. Gemini chat     — see ai-chat.js. Talks to Google DIRECTLY from the
 *                       student's browser with the student's own free key;
 *                       memory, history and files stay in the browser.
 *  4. Simulations     — PhET iframe (loads from phet.colorado.edu, nothing from us).
 *  3. 3D molecules    — lazy-loaded 3Dmol.js and preset files from AITTS.
 *                       Other names go directly to PubChem or NCI CACTUS, PDB IDs to RCSB.
 *
 * Only the Ask AI report needs a backend API call (one small POST, cached).
 */
(function () {
  'use strict';

  var DMOL_URL = '/molecules/3dmol-2.5.5/3Dmol-min.js';
  var DMOL_SRI = 'sha384-OsczYbldvrHgslr9fFp/i4GiLSeuw9l+QIlv99ITw8soOwXcoGeflFMLg+CU/X1d';

  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } }
  function lsDel(k) { try { localStorage.removeItem(k); } catch (e) {} }
  function tst(m, t) { if (window.toast) window.toast(m, t || 'info'); }
  function userKey() { var u = window.S && window.S.user; return (u && (u.uid || u._id || u.email)) || 'anon'; }

  // ---------- styles (injected once, only when this file is used) ----------
  var css = '' +
    '.tl-seg{display:flex;gap:8px;margin-bottom:14px;flex-wrap:wrap}' +
    '.tl-seg button{flex:1;min-width:100px;padding:10px 12px;border-radius:var(--radius-sm);border:1.5px solid var(--border);background:var(--bg-card);color:var(--text-sec);font-weight:700;font-size:13px;cursor:pointer;font-family:var(--font)}' +
    '.tl-seg button.active{border-color:var(--gold);color:var(--gold);background:var(--gold-glow)}' +
    '.tl-card{background:var(--bg-card);border:1.5px solid var(--border);border-radius:var(--radius);padding:16px;margin-bottom:12px}' +
    '#tools-root input[type=checkbox]{width:18px;height:18px;padding:0;margin:0;flex:none;min-width:0;accent-color:var(--gold)}' +
    '.tl-note{font-size:12px;color:var(--text-muted);line-height:1.6}' +
    '.tl-row{display:flex;gap:8px;align-items:center;flex-wrap:wrap}' +
    '.tl-row input,.tl-row select{flex:1;min-width:120px}' +
    '.tl-chips{display:flex;gap:6px;flex-wrap:wrap;margin:10px 0}' +
    '.tl-chip{padding:5px 11px;border-radius:999px;border:1.5px solid var(--gold-border);background:var(--gold-pale);color:var(--gold);font-size:12px;font-weight:600;cursor:pointer;font-family:var(--font)}' +
    '#tl-viewer{position:relative;width:100%;height:340px;border:1.5px solid var(--border);border-radius:var(--radius);overflow:hidden;background:var(--bg-elevated)}' +
    '.air-sec{margin-bottom:14px}.air-h{font-size:11px;font-weight:800;letter-spacing:1px;text-transform:uppercase;color:var(--gold);margin-bottom:6px;display:flex;align-items:center;gap:6px}' +
    '.air-p{font-size:13.5px;line-height:1.65;color:var(--text)}' +
    '.air-weak{border:1px solid var(--border);border-left:3px solid var(--red,#c53030);border-radius:8px;padding:9px 12px;margin-bottom:8px;background:var(--bg-elevated)}' +
    '.air-weak b{font-size:13.5px}.air-weak div{font-size:12.5px;color:var(--text-sec);margin-top:2px}' +
    '.air-li{font-size:13.5px;line-height:1.6;padding:3px 0 3px 18px;position:relative}.air-li:before{content:"\\2022";position:absolute;left:4px;color:var(--gold);font-weight:900}' +
    '.air-dots span{display:inline-block;width:7px;height:7px;margin:0 3px;border-radius:50%;background:var(--gold);animation:airb 1s infinite ease-in-out}.air-dots span:nth-child(2){animation-delay:.15s}.air-dots span:nth-child(3){animation-delay:.3s}' +
    '.sim-bar{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:10px}.sim-bar select{flex:1;min-width:180px}' +
    '.sim-wrap{position:relative;width:100%;aspect-ratio:16/9;background:var(--bg-elevated);border:1.5px solid var(--border);border-radius:var(--radius);overflow:hidden}' +
    '@supports not (aspect-ratio:16/9){.sim-wrap{height:0;padding-top:56.25%}}' +
    '.sim-wrap:fullscreen{aspect-ratio:auto;border-radius:0;border:0}.sim-wrap:-webkit-full-screen{aspect-ratio:auto;border-radius:0;border:0}' +
    '.sim-frame{position:absolute;inset:0;width:100%;height:100%;border:0;background:#fff;visibility:hidden}.sim-wrap.is-ready .sim-frame{visibility:visible}' +
    '.sim-overlay{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;padding:16px;text-align:center;background:var(--bg-elevated);color:var(--text-sec);font-size:14px;line-height:1.5}' +
    '.sim-wrap.is-ready .sim-overlay{display:none}.sim-overlay i.sim-ico{font-size:34px;color:var(--gold)}' +
    '.sim-spin{width:46px;height:46px;border:4px solid var(--border);border-top-color:var(--gold);border-radius:50%;animation:simspin .8s linear infinite}' +
    '@keyframes simspin{to{transform:rotate(360deg)}}@media (prefers-reduced-motion:reduce){.sim-spin{animation-duration:2.4s}}' +
    '.sim-attr{margin-top:12px;font-size:11.5px;color:var(--text-muted);text-align:center;line-height:1.6}.sim-attr a{color:var(--gold)}' +
    '@keyframes airb{0%,80%,100%{opacity:.25;transform:scale(.8)}40%{opacity:1;transform:scale(1.1)}}';
  var styled = false;
  function ensureStyle() { if (styled) return; styled = true; var s = document.createElement('style'); s.textContent = css; document.head.appendChild(s); }

  // =====================================================================
  // 1. ASK AI REPORT (server-generated, cached in localStorage)
  // =====================================================================
  var RPT_PREFIX = 'aiits_ai_r_';
  function rptKey(testId, sig) { return RPT_PREFIX + userKey() + '_' + testId + '_' + sig; }
  function pruneReports() {
    try {
      var ks = [];
      for (var i = 0; i < localStorage.length; i++) { var k = localStorage.key(i); if (k && k.indexOf(RPT_PREFIX) === 0) ks.push(k); }
      if (ks.length <= 30) return;
      var withT = ks.map(function (k) { var t = 0; try { t = JSON.parse(localStorage.getItem(k)).t || 0; } catch (e) {} return { k: k, t: t }; }).sort(function (a, b) { return a.t - b.t; });
      withT.slice(0, ks.length - 30).forEach(function (x) { lsDel(x.k); });
    } catch (e) {}
  }

  function renderReport(r) {
    function list(a) { return (a || []).map(function (x) { return '<div class="air-li">' + esc(x) + '</div>'; }).join(''); }
    var h = '';
    h += '<div class="air-sec"><div class="air-h"><i class="fas fa-bullseye"></i> Overview</div><div class="air-p">' + esc(r.summary) + '</div></div>';
    h += '<div class="air-sec"><div class="air-h"><i class="fas fa-clock"></i> Time management</div><div class="air-p">' + esc(r.time) + '</div></div>';
    if (r.strengths && r.strengths.length) h += '<div class="air-sec"><div class="air-h"><i class="fas fa-thumbs-up"></i> What went well</div>' + list(r.strengths) + '</div>';
    if (r.weakAreas && r.weakAreas.length) h += '<div class="air-sec"><div class="air-h"><i class="fas fa-triangle-exclamation"></i> Weak areas</div>' +
      r.weakAreas.map(function (w) { return '<div class="air-weak"><b>' + esc(w.topic) + '</b><div>' + esc(w.why) + '</div></div>'; }).join('') + '</div>';
    if (r.focus && r.focus.length) h += '<div class="air-sec"><div class="air-h"><i class="fas fa-route"></i> Where to focus next</div>' + list(r.focus) + '</div>';
    h += '<p class="tl-note" style="margin-top:6px"><i class="fas fa-circle-info"></i> AI-generated from your answers &mdash; use it as a guide, not a verdict.</p>';
    return h;
  }

  function askAI(testId, sig) {
    ensureStyle();
    var old = $('ai-modal'); if (old) old.remove();
    var m = document.createElement('div');
    m.id = 'ai-modal';
    m.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.5);backdrop-filter:blur(4px);z-index:1100;display:flex;align-items:center;justify-content:center;padding:16px';
    m.innerHTML = '<div style="background:var(--bg-card);border-radius:12px;padding:22px;max-width:640px;width:100%;max-height:86vh;overflow-y:auto;box-shadow:0 4px 24px rgba(0,0,0,0.25)">' +
      '<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:14px"><h3 style="margin:0;font-size:16px"><i class="fas fa-wand-magic-sparkles" style="color:var(--gold)"></i> AI Result Analysis</h3>' +
      '<button id="ai-x" style="background:none;border:none;font-size:22px;cursor:pointer;color:#888;line-height:1">&times;</button></div>' +
      '<div id="ai-body"></div></div>';
    document.body.appendChild(m);
    m.onclick = function (e) { if (e.target === m) m.remove(); };
    $('ai-x').onclick = function () { m.remove(); };
    var body = $('ai-body');

    var key = rptKey(testId, sig || '0');
    var cached = null; try { cached = JSON.parse(lsGet(key) || 'null'); } catch (e) {}
    if (cached && cached.r) { body.innerHTML = renderReport(cached.r); return; }

    body.innerHTML = '<div style="text-align:center;padding:30px 10px;color:var(--text-muted)"><div class="air-dots"><span></span><span></span><span></span></div><p style="margin-top:12px;font-size:13px">Reading your answers and timing&hellip;</p></div>';
    var qt = null; try { qt = JSON.parse(lsGet('aiits_qt_' + userKey() + '_' + testId) || 'null'); } catch (e) {}
    window.api('/api/ai-analytics', { method: 'POST', body: JSON.stringify({ testId: testId, qTimes: qt || undefined }) })
      .then(function (d) {
        if (!$('ai-body')) return;
        lsSet(key, JSON.stringify({ t: Date.now(), r: d.report })); pruneReports();
        $('ai-body').innerHTML = renderReport(d.report);
      }).catch(function (e) {
        if (!$('ai-body')) return;
        $('ai-body').innerHTML = '<p style="color:var(--red);font-size:13.5px;line-height:1.6"><i class="fas fa-circle-exclamation"></i> ' + esc(e.message || 'Could not get AI analysis.') + '</p>' +
          '<button class="btn btn-outline btn-sm" onclick="askAI(\'' + esc(testId) + '\',\'' + esc(sig || '0') + '\')"><i class="fas fa-rotate"></i> Try again</button>';
      });
  }

  // =====================================================================
  // 2. GEMINI CHAT (code lives in ai-chat.js, fetched only when this pane opens)
  // =====================================================================
  var chatP = null;
  function loadChat() {
    if (window.AIITSChat) return Promise.resolve();
    if (chatP) return chatP;
    chatP = new Promise(function (ok, bad) {
      var s = document.createElement('script');
      s.src = '/ai-chat.js?v=2';
      s.onload = function () { window.AIITSChat ? ok() : bad(new Error('Chat failed to start')); };
      s.onerror = function () { chatP = null; bad(new Error('Could not load the chat. Check your internet and try again.')); };
      document.head.appendChild(s);
    });
    return chatP;
  }
  function mountGemini(root) {
    root.innerHTML = '<p class="tl-note" style="padding:12px">Loading chat&hellip;</p>';
    loadChat().then(function () { if (root.isConnected) window.AIITSChat.mount(root); })
      .catch(function (e) { root.innerHTML = '<p style="color:var(--red);padding:12px;font-size:13px">' + esc(e.message) + '</p>'; });
  }

  // =====================================================================
  // 3. 3D MOLECULES (3Dmol.js, lazy)
  // =====================================================================
  var libPromise = null, viewer = null, spinOn = false;
  var molCache = new Map();
  var PRESETS = ['Water', 'Methane', 'Ethanol', 'Benzene', 'Acetic acid', 'Cyclohexane', 'Aspirin', 'Caffeine', 'PDB:1CRN', 'PDB:2HHB'];

  function loadLib() {
    if (window.$3Dmol) return Promise.resolve();
    if (libPromise) return libPromise;
    libPromise = new Promise(function (ok, bad) {
      var s = document.createElement('script');
      s.src = DMOL_URL; s.integrity = DMOL_SRI; s.crossOrigin = 'anonymous';
      s.onload = function () {
        if (window.$3Dmol) return ok();
        libPromise = null;
        bad(new Error('3Dmol did not initialise'));
      };
      s.onerror = function () { libPromise = null; bad(new Error('Could not load the 3D library. Check your internet and try again.')); };
      document.head.appendChild(s);
    });
    return libPromise;
  }

  // A failed DNS lookup for PubChem must not disable all custom searches.
  // Both services return SDF directly to the browser, without an AITTS proxy.
  async function fetchNamedMolecule(name) {
    var encoded = encodeURIComponent(name);
    var sources = [
      { name: 'PubChem', url: 'https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/name/' + encoded + '/SDF?record_type=3d' },
      { name: 'NCI CACTUS', url: 'https://cactus.nci.nih.gov/chemical/structure/' + encoded + '/file?format=sdf&get3d=true' }
    ];
    var noModel = false;
    for (const source of sources) {
      const controller = new AbortController();
      const timeout = setTimeout(function () { controller.abort(); }, 8000);
      try {
        const response = await fetch(source.url, {
          signal: controller.signal, credentials: 'omit', referrerPolicy: 'no-referrer'
        });
        if (!response.ok) {
          if (response.status === 404) noModel = true;
          continue;
        }
        const data = await response.text();
        // Reject error pages, empty records and flat drawings before clearing the viewer.
        const header = data.split(/\r?\n/, 4);
        if (!header[1]?.includes('3D') || !(parseInt(header[3], 10) > 0) || !/^M  END/m.test(data)) {
          noModel = true;
          continue;
        }
        return { data: data, fmt: 'sdf', label: name + ' (' + source.name + ')' };
      } catch (err) {
        // Network failures, including timeouts while reading the response, are retryable.
        if (err.name !== 'AbortError' && err.name !== 'TypeError' && err.name !== 'NetworkError') throw err;
      } finally {
        clearTimeout(timeout);
      }
    }
    if (noModel) throw new Error('No 3D model found for "' + name + '". Check the spelling or try another name.');
    throw new Error('Could not reach the 3D services. Check your connection and try again, or select a built-in example.');
  }

  function fetchStructure(q) {
    q = q.trim().replace(/\s+/g, ' ');
    var pdb = /^pdb:\s*([0-9][A-Za-z0-9]{3})$/i.exec(q) || (/^[0-9][A-Za-z0-9]{3}$/.test(q) ? [0, q] : null);
    var id = pdb && pdb[1].toUpperCase();
    var key = id ? 'pdb:' + id.toLowerCase() : q.toLowerCase();
    if (molCache.has(key)) return molCache.get(key);
    var preset = PRESETS.find(function (name) { return name.toLowerCase() === key; });
    var lookup = preset || id ? fetchPresetOrProtein(preset, id, key) : fetchNamedMolecule(q);
    var request = lookup.catch(function (err) {
      molCache.delete(key);
      throw err;
    });
    molCache.set(key, request);
    return request;
  }

  function fetchPresetOrProtein(preset, id, key) {
    var url = preset ? '/molecules/' + (id ? id + '.pdb' : key.replace(/ /g, '-') + '.sdf') + '?v=1'
      : 'https://files.rcsb.org/download/' + id + '.pdb';
    return fetch(url).catch(function () {
      throw new Error(preset ? 'Could not load this model. Check your connection and try again.'
        : 'Could not reach RCSB. Try one of the built-in examples above.');
    }).then(function (r) {
      if (!r.ok) {
        if (!preset && r.status === 404) throw new Error('No structure found for PDB ' + id + '. Check the PDB ID.');
        throw new Error('Could not load this model. Please try again.');
      }
      return r.text();
    }).then(function (t) {
      if (id ? !/^(ATOM  |HETATM)/m.test(t) : !/^M  END/m.test(t)) throw new Error('Invalid structure data. Try another molecule.');
      return { data: t, fmt: id ? 'pdb' : 'sdf', label: id ? 'PDB ' + id + ' (RCSB)' : preset + ' (PubChem)' };
    });
  }

  function applyStyle(style, fmtName) {
    if (!viewer) return;
    var st;
    if (style === 'cartoon' && fmtName === 'pdb') st = { cartoon: { color: 'spectrum' } };
    else if (style === 'sphere') st = { sphere: {} };
    else if (style === 'stick') st = { stick: { radius: 0.18 } };
    else st = { stick: { radius: 0.14 }, sphere: { scale: 0.28 } };
    viewer.setStyle({}, st);
    viewer.render();
  }

  function mountMol(root) {
    root.innerHTML = '<div class="tl-row"><input type="text" id="tl-q" placeholder="Molecule name (e.g. ethanol) or PDB id (e.g. PDB:1CRN)" maxlength="60"><button class="btn btn-gold" id="tl-go"><i class="fas fa-cube"></i> Show</button></div>' +
      '<div class="tl-chips">' + PRESETS.map(function (p) { return '<button class="tl-chip" data-q="' + esc(p) + '">' + esc(p.replace('PDB:', 'PDB ')) + '</button>'; }).join('') + '</div>' +
      '<div id="tl-viewer"></div>' +
      '<div class="tl-row" style="margin-top:10px"><select id="tl-style"><option value="ballstick">Ball &amp; stick</option><option value="stick">Stick</option><option value="sphere">Space-filling</option><option value="cartoon">Cartoon (proteins)</option></select>' +
      '<label class="tl-note" style="display:flex;align-items:center;gap:6px"><input type="checkbox" id="tl-spin" style="flex:none;min-width:0"> Auto-rotate</label></div>' +
      '<p class="tl-note" id="tl-info" role="status" style="margin-top:8px"></p>';
    var cur = null, latest = 0;
    function show(q) {
      q = q.trim();
      if (!q) return;
      var requestId = ++latest;
      var info = $('tl-info'); info.textContent = 'Loading ' + q + '\u2026';
      Promise.all([loadLib(), fetchStructure(q)]).then(function (res) {
        if (!root.isConnected || requestId !== latest) return;
        var m = res[1], el = $('tl-viewer'); if (!el) return;
        if (!viewer) viewer = window.$3Dmol.createViewer(el, { backgroundColor: document.documentElement.getAttribute('data-theme') === 'dark' ? '#1c1c18' : '#ffffff' });
        viewer.clear(); viewer.addModel(m.data, m.fmt);
        cur = m;
        var sel = $('tl-style');
        if (m.fmt === 'pdb' && sel.value !== 'cartoon') sel.value = 'cartoon';
        else if (m.fmt === 'sdf' && sel.value === 'cartoon') sel.value = 'ballstick';
        applyStyle(sel.value, m.fmt);
        viewer.zoomTo(); viewer.resize(); viewer.render(); viewer.spin(!!$('tl-spin').checked);
        info.textContent = m.label + ' \u2014 drag to rotate, scroll/pinch to zoom.';
      }).catch(function (e) {
        if (root.isConnected && requestId === latest) info.textContent = '\u26A0 ' + e.message;
      });
    }
    $('tl-go').onclick = function () { show($('tl-q').value); };
    $('tl-q').onkeydown = function (e) { if (e.key === 'Enter') show(this.value); };
    Array.prototype.forEach.call(root.querySelectorAll('.tl-chip'), function (b) { b.onclick = function () { $('tl-q').value = b.getAttribute('data-q'); show(b.getAttribute('data-q')); }; });
    $('tl-style').onchange = function () { applyStyle(this.value, cur && cur.fmt); };
    $('tl-spin').onchange = function () { spinOn = this.checked; if (viewer) viewer.spin(spinOn); };
    viewer = null; // the old canvas was destroyed with the old DOM
    show('Ethanol');
  }

  // =====================================================================
  // 4. PHYSICS / SCIENCE SIMULATIONS (PhET, embedded straight from phet.colorado.edu)
  //    The iframe loads from PhET's servers into the student's browser, so our
  //    server carries zero load. Nothing is fetched until the student picks a sim.
  // =====================================================================
  var SIMS = [
    { g: 'Mechanics', l: [['projectile-motion', 'Projectile Motion'], ['forces-and-motion-basics', 'Forces and Motion: Basics'], ['energy-skate-park-basics', 'Energy Skate Park: Basics'],
      ['pendulum-lab', 'Pendulum Lab'], ['masses-and-springs', 'Masses & Springs'], ['collision-lab', 'Collision Lab'], ['moving-man', 'Moving Man'], ['friction', 'Friction'], ['gravity-force-lab', 'Gravity Force Lab']] },
    { g: 'Electricity & Magnetism', l: [['circuit-construction-kit-dc', 'Circuit Construction Kit: DC'], ['ohms-law', "Ohm's Law"], ['resistance-in-a-wire', 'Resistance in a Wire'], ['faradays-law', "Faraday's Law"]] },
    { g: 'Waves, Light & Heat', l: [['wave-on-a-string', 'Wave on a String'], ['waves-intro', 'Waves Intro'], ['bending-light', 'Bending Light'], ['geometric-optics', 'Geometric Optics'], ['blackbody-spectrum', 'Blackbody Spectrum']] },
    { g: 'Fluids & Gases', l: [['density', 'Density'], ['fluid-pressure-and-flow', 'Fluid Pressure and Flow'], ['gas-properties', 'Gas Properties'], ['states-of-matter', 'States of Matter']] },
    { g: 'Chemistry', l: [['build-an-atom', 'Build an Atom'], ['molecule-polarity', 'Molecule Polarity'], ['ph-scale', 'pH Scale'], ['balancing-chemical-equations', 'Balancing Chemical Equations']] }
  ];
  var SIM_LAST = 'aiits_sim_last';
  function simName(id) { var n = id; SIMS.forEach(function (g) { g.l.forEach(function (x) { if (x[0] === id) n = x[1]; }); }); return n; }
  function simUrl(id) { return 'https://phet.colorado.edu/sims/html/' + id + '/latest/' + id + '_en.html'; }
  var simCleanup = null;
  var SLOW_MS = 20000;

  function mountSim(root) {
    var last = lsGet(SIM_LAST) || 'projectile-motion';
    var sel = SIMS.map(function (g) {
      return '<optgroup label="' + esc(g.g) + '">' + g.l.map(function (x) { return '<option value="' + x[0] + '"' + (x[0] === last ? ' selected' : '') + '>' + esc(x[1]) + '</option>'; }).join('') + '</optgroup>';
    }).join('');
    root.innerHTML =
      '<div class="sim-bar"><select id="sim-sel" aria-label="Choose a simulation">' + sel + '</select>' +
      '<button class="btn btn-outline btn-sm" id="sim-fs" title="Fullscreen"><i class="fas fa-expand"></i></button>' +
      '<a class="btn btn-outline btn-sm" id="sim-new" target="_blank" rel="noopener noreferrer" title="Open in a new tab"><i class="fas fa-up-right-from-square"></i></a></div>' +
      '<div class="sim-wrap" id="sim-wrap">' +
        '<iframe class="sim-frame" id="sim-frame" title="PhET simulation" allow="fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin" hidden></iframe>' +
        '<div class="sim-overlay" id="sim-ov" role="status" aria-live="polite"></div>' +
      '</div>' +
      '<p class="tl-note" style="margin-top:8px;text-align:center">Tip: on a phone, tap <i class="fas fa-expand"></i> or rotate to landscape for a bigger view.</p>' +
      '<p class="sim-attr">PhET Interactive Simulations, University of Colorado Boulder, <a href="https://colorado.edu" target="_blank" rel="noopener noreferrer">https://colorado.edu</a></p>';

    var wrap = $('sim-wrap'), frame = $('sim-frame'), ov = $('sim-ov'), select = $('sim-sel');
    var current = null, token = 0, slowT = null;
    function online() { return navigator.onLine !== false; }

    function setState(st) {
      wrap.classList.toggle('is-ready', st === 'ready');
      frame.hidden = (st === 'offline' || st === 'empty');
      if (st === 'loading') ov.innerHTML = '<div class="sim-spin"></div><div>Loading simulation&hellip;</div>';
      else if (st === 'slow') ov.innerHTML = '<div class="sim-spin"></div><div>Still loading &mdash; this is taking longer than usual.</div><button class="btn btn-outline btn-sm" id="sim-retry"><i class="fas fa-rotate"></i> Try again</button>';
      else if (st === 'offline') ov.innerHTML = '<i class="fas fa-wifi sim-ico" style="opacity:.55"></i><div style="max-width:320px">This simulation requires an internet connection. Please check your network.</div>';
      else if (st === 'empty') ov.innerHTML = '<i class="fas fa-flask sim-ico"></i><div>Pick a simulation to start.<br><span class="tl-note">It loads straight from PhET &mdash; free, and only when you ask for it.</span></div><button class="btn btn-gold" id="sim-go"><i class="fas fa-play"></i> Launch ' + esc(simName(select.value)) + '</button>';
      var r = $('sim-retry'); if (r) r.onclick = function () { load(current); };
      var g = $('sim-go'); if (g) g.onclick = function () { load(select.value); };
    }
    function stop() { token++; clearTimeout(slowT); try { frame.onload = null; frame.src = 'about:blank'; } catch (e) {} }

    function load(id) {
      if (!id) return;
      current = id; lsSet(SIM_LAST, id);
      $('sim-new').href = simUrl(id);
      stop();
      if (!online()) { setState('offline'); return; }
      var my = token;
      setState('loading');
      frame.title = 'PhET simulation: ' + simName(id);
      frame.onload = function () { if (my !== token) return; clearTimeout(slowT); setState('ready'); };
      frame.hidden = false;
      frame.src = simUrl(id);
      slowT = setTimeout(function () { if (my === token && !wrap.classList.contains('is-ready')) setState('slow'); }, SLOW_MS);
    }

    select.onchange = function () { load(select.value); };
    $('sim-fs').onclick = function () {
      var el = wrap, f = el.requestFullscreen || el.webkitRequestFullscreen;
      if (f) { try { f.call(el); } catch (e) {} }
      else if (current) window.open(simUrl(current), '_blank', 'noopener');
    };
    function goOffline() { stop(); setState('offline'); }
    function goOnline() { if (current) load(current); }
    window.addEventListener('offline', goOffline);
    window.addEventListener('online', goOnline);
    simCleanup = function () { stop(); window.removeEventListener('offline', goOffline); window.removeEventListener('online', goOnline); };

    if (!online()) setState('offline'); else setState('empty');
  }

  // =====================================================================
  // Tools home
  // =====================================================================
  var which = 'mol';
  function mount(root, initial) {
    ensureStyle();
    const choices = [
      ['mol', 'atom', '3D Molecules'], ['sim', 'wave-square', 'Physics Simulation'],
      ['saved', 'bookmark', 'Saved Questions'], ['gemini', 'robot', 'Gemini AI']
    ];
    const group = document.createElement('div');
    group.className = 'tl-seg student-tools';
    group.setAttribute('role','group');
    group.setAttribute('aria-label','Study tools');
    const content = document.createElement('div');
    root.replaceChildren(group, content);
    function pick(w) {
      which = w;
      for (const button of group.children) {
        const selected = button.id === 'tl-t-' + w;
        button.classList.toggle('active',selected);
        button.setAttribute('aria-pressed',selected);
      }
      pause();
      viewer = null;
      // A pending chat import must not overwrite a newly selected tab.
      const pane = document.createElement('div');
      pane.id = 'tl-pane';
      content.replaceChildren(pane);
      if (w === 'saved') Study.saved(pane);
      else if (w === 'gemini') mountGemini(pane);
      else if (w === 'mol') mountMol(pane);
      else mountSim(pane);
    }
    for (const [name, icon, label] of choices) {
      const button = document.createElement('button');
      button.id = 'tl-t-' + name;
      button.type = 'button';
      button.innerHTML = '<i aria-hidden="true" class="fas fa-' + icon + '"></i> ' + label;
      button.onclick = () => pick(name);
      group.append(button);
    }
    pick(initial || which);
  }
  function pause() { if (viewer) { try { viewer.spin(false); } catch (e) {} } if (simCleanup) { simCleanup(); simCleanup = null; } }
  // The sidebar can change canvas width without resizing the window.
  if (window.ResizeObserver) {
    new ResizeObserver(function () {
      if (viewer && $('tl-viewer') && $('tl-viewer').clientWidth) viewer.resize();
    }).observe($('tools-root'));
  } else window.addEventListener('resize', function () { if (viewer && $('tl-viewer')) { try { viewer.resize(); } catch (e) {} } });

  window.AIITSTools = { mount: mount, pause: pause, askAI: askAI };
})();

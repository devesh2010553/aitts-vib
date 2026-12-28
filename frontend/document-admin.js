const destinations = { cbse:'CBSE Prep', resources:'Resources', both:'CBSE Prep + Resources' };
const endpoint = '/api/documents/admin';
const states = new WeakMap();

// Check the same public URL as the student View link. Never send the PDF
// through the app server or use privileged Cloudinary credentials here.
async function checkDelivery(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(),8000);
  try {
    const result = await fetch(url, {
      method:'HEAD', credentials:'omit', cache:'no-store', redirect:'error',
      referrerPolicy:'no-referrer', signal:controller.signal
    });
    if (result.status === 401 || result.status === 403) {
      return 'Cloudinary blocked access (' + result.status + '). In the PDF’s Cloudinary environment, check Settings → Security → Allow delivery of PDF and ZIP files. This setting applies to the whole environment. If already enabled, check the asset’s access controls and retry after cached errors expire.';
    }
    if (result.status === 404) return 'PDF not found (404). Check the original URL in Cloudinary.';
    if (!result.ok) return 'Could not verify the link (HTTP ' + result.status + '). Open the title to check it.';
    if (!/^application\/pdf(?:;|$)/i.test(result.headers.get('content-type') || '')) {
      return 'Link responded, but the PDF type could not be confirmed. Open the title to check it.';
    }
    return 'Cloudinary reports that the PDF is accessible.';
  } catch {
    return 'Could not verify the link. Open the title to test it directly.';
  } finally { clearTimeout(timer); }
}

export function mount(root) {
  if (states.has(root) && root.querySelector('form')) return states.get(root)();
  root.innerHTML = `
    <style>
      .document-grid { display:grid; grid-template-columns:minmax(0,4fr) minmax(0,5fr); gap:20px; align-items:start; }
      .document-grid h3 { font-size:18px; margin-bottom:16px; }
      .document-grid form { scroll-margin-top:130px; }
      .document-grid label { display:block; font-weight:600; font-size:14px; margin:0 0 14px; }
      .document-grid :is(input,select) { margin-top:6px; min-width:0; }
      .document-grid .doc-check { display:flex; gap:9px; align-items:center; }
      .document-grid input[type=checkbox] { width:18px; height:18px; margin:0; accent-color:var(--gold); }
      .document-grid [hidden] { display:none!important; }
      .document-grid :is(p,small) { color:var(--text-sec); font-size:13px; line-height:1.5; }
      .document-grid [role=status]:not(:empty) { padding:10px; background:var(--gold-pale); border-radius:8px; margin:12px 0; }
      .document-grid .doc-actions { display:flex; flex-wrap:wrap; gap:8px; align-items:center; margin-top:16px; }
      .doc-item { display:flex; flex-wrap:wrap; gap:12px; align-items:center; padding:16px 0; border-bottom:1px solid var(--border); }
      .doc-item div { flex:1 1 165px; min-width:0; overflow-wrap:anywhere; }
      .doc-item a { font-size:15px; font-weight:600; color:var(--text); }
      .doc-item small { display:block; margin-top:5px; }
      .doc-item .doc-result { flex:1 0 100%; margin:0; }
      .doc-item .doc-result:empty { display:none; }
      .doc-item:last-child { border:0; }
      .doc-list>p { margin-top:16px; }
      @media(max-width:850px) {
        .document-grid { grid-template-columns:minmax(0,1fr); gap:0; }
        .document-grid .form-card { padding:16px; }
        .document-grid :is(input,select) { font-size:16px; }
      }
    </style>
    <div class="document-grid">
      <form class="form-card">
        <h3>Add Document</h3>
        <label>Document name
          <input name="title" required maxlength="140" placeholder="e.g. Physics · Quick Formula Revision">
        </label>
        <div class="doc-source">
          <label>PDF source
            <select name="source">
              <option value="file">Upload a PDF to Cloudinary</option>
              <option value="link">Use an existing Cloudinary URL</option>
            </select>
          </label>
          <label>PDF file · up to 10 MB
            <input type="file" name="pdf" accept=".pdf,application/pdf">
          </label>
          <label>Original PDF URL
            <input type="url" name="url" maxlength="2048" placeholder="https://res.cloudinary.com/…">
            <small>In Cloudinary Media Library, select Copy URL → Original.</small>
          </label>
        </div>
        <label>Show in
          <select name="placement" required>
            <option value="">Choose a student tab</option>
            <option value="cbse">CBSE Prep</option>
            <option value="resources">Resources</option>
            <option value="both">Both</option>
          </select>
        </label>
        <label class="doc-check"><input type="checkbox" name="pinned"> Pin at the top</label>
        <label class="doc-check"><input type="checkbox" name="published" checked> Show to students</label>
        <p>Anyone with the Cloudinary link can open this PDF. Hiding it removes it from student lists only.</p>
        <p role="status"></p>
        <div class="doc-actions">
          <button class="btn btn-gold" type="submit">Save document</button>
          <button class="btn btn-ghost" type="button" hidden>Cancel</button>
        </div>
      </form>
      <section class="form-card">
        <h3>Manage documents</h3>
        <p>Select a title to view the PDF. Edit its name, placement, pin or visibility at any time.</p>
        <input type="search" aria-label="Find documents" placeholder="Find a document">
        <div class="doc-list"></div>
      </section>
    </div>`;
  const form = root.querySelector('form');
  const f = form.elements;
  const search = root.querySelector('input[type=search]');
  const list = root.querySelector('.doc-list');
  const status = form.querySelector('[role=status]');
  const [save,cancel] = form.querySelectorAll('button');
  let editing = null;
  let docs = [];
  let sequence = 0;
  let saveVersion = 0;

  function source() {
    form.querySelector('.doc-source').hidden = !!editing;
    for (const input of [f.pdf,f.url]) {
      const active = !editing && (input === f.pdf) === (f.source.value === 'file');
      input.required = active;
      input.disabled = !active;
      input.closest('label').hidden = !active;
    }
  }
  function change(doc) {
    ++saveVersion;
    editing = doc;
    form.reset();
    status.textContent = '';
    if (doc) {
      f.title.value = doc.title;
      f.placement.value = doc.placement;
      f.pinned.checked = doc.pinned;
      f.published.checked = doc.published;
    }
    form.querySelector('h3').textContent = doc ? 'Edit document' : 'Add Document';
    save.textContent = doc ? 'Save changes' : 'Save document';
    cancel.hidden = !doc;
    source();
  }
  function render() {
    list.replaceChildren();
    const term = search.value.toLowerCase().trim();
    for (const doc of docs) {
      if (!doc.title.toLowerCase().includes(term)) continue;
      const row = document.createElement('div');
      row.className = 'doc-item';
      row.innerHTML = '<div><a target="_blank" rel="noopener noreferrer"></a><small></small></div><button class="btn btn-ghost btn-sm">Edit</button><button class="btn btn-outline btn-sm">Check link</button><small class="doc-result" role="status"></small>';
      const link = row.querySelector('a');
      link.textContent = doc.title;
      link.href = doc.url;
      row.querySelector('small').textContent = [destinations[doc.placement],doc.pinned && 'Pinned',
        !doc.published && 'Hidden'].filter(Boolean).join(' · ');
      row.querySelector('button').onclick = () => {
        if (save.disabled) return;
        change(doc);
        form.scrollIntoView({block:'start'});
        f.title.focus({preventScroll:true});
      };
      const check = row.querySelector('.btn-outline');
      check.setAttribute('aria-label','Check link for ' + doc.title);
      check.onclick = async () => {
        const result = row.querySelector('.doc-result');
        check.disabled = true;
        result.textContent = 'Checking public access…';
        result.textContent = await checkDelivery(doc.url);
        check.disabled = false;
      };
      list.append(row);
    }
    if (!list.children.length) {
      const p = document.createElement('p');
      p.textContent = term ? 'No matching documents.' : 'Your first PDF will appear here.';
      list.append(p);
    }
  }
  async function refresh() {
    const request = ++sequence;
    try {
      const result = await api(endpoint);
      if (request !== sequence) return;
      docs = result;
      render();
    } catch {
      if (request !== sequence) return;
      list.innerHTML = '<p>Could not load documents. <button class="btn btn-ghost btn-sm">Retry</button></p>';
      list.querySelector('button').onclick = refresh;
    }
  }
  search.oninput = render;
  f.source.onchange = source;
  cancel.onclick = () => change(null);
  form.onsubmit = async event => {
    event.preventDefault();
    if (save.disabled) return;
    const values = {title:f.title.value.trim(), placement:f.placement.value, pinned:f.pinned.checked, published:f.published.checked};
    if (!values.title) { status.textContent = 'Enter a document name.'; return; }
    const file = f.pdf.files[0];
    const upload = !editing && f.source.value === 'file';
    if (upload && (!file || file.size > 10*1024*1024)) {
      status.textContent = 'Choose a PDF up to 10 MB or use an existing Cloudinary URL.';
      return;
    }
    const body = new FormData();
    for (const [key,value] of Object.entries(values)) body.set(key,value);
    if (!editing) {
      if (upload) body.set('pdf',file);
      else body.set('url',f.url.value.trim());
    }
    ++saveVersion;
    status.textContent = upload ? 'Uploading PDF to Cloudinary…' : 'Saving…';
    for (const field of f) field.disabled = true;
    try {
      let saved;
      if (editing) {
        saved = await api(endpoint + '/' + editing._id,{method:'PATCH',body:JSON.stringify(values)});
      } else {
        const response = await fetch(endpoint,{method:'POST', credentials:'same-origin', body});
        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
          if (data.url) { f.source.value = 'link'; f.url.value = data.url; refresh(); }
          throw new Error(data.error || 'Upload failed. Check the file size and connection.');
        }
        saved = data;
      }
      change(null);
      search.value = '';
      const message = values.published ? 'Saved to ' + destinations[values.placement] + '.' : 'Saved. Hidden from students.';
      status.textContent = message;
      if (values.published && saved?.url) {
        const version = saveVersion;
        status.textContent += ' Checking public access…';
        checkDelivery(saved.url).then(result => {
          if (saveVersion === version) status.textContent = message + ' ' + result;
        });
      }
      await refresh();
    } catch (e) { status.textContent = e.message || 'Could not save the document.'; }
    finally {
      for (const field of f) field.disabled = false;
      source();
    }
  };
  source();
  states.set(root,refresh);
  list.textContent = 'Loading documents…';
  refresh();
}

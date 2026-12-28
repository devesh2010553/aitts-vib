// Both destinations share one small list. PDF bytes are requested only by a View link.
const cache = new WeakMap();
function load(owner, force) {
  let item = cache.get(owner);
  if (force || !item || item.until < Date.now()) {
    item = { until: Date.now() + 45000 };
    item.data = api('/api/documents').catch(error => {
      if (item === cache.get(owner)) cache.delete(owner);
      throw error;
    });
    cache.set(owner,item);
  }
  return item.data;
}
function card(doc) {
  const link = document.createElement('a');
  link.className = 'paper-card';
  link.href = doc.url;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.setAttribute('aria-label','View ' + doc.title + ' (PDF, new tab)');
  link.innerHTML = `<span class="paper-label">PDF</span>
    <span class="paper-name"></span>
    <span class="cbse-view">View <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M14 3h7v7M21 3l-11 11M10 4H5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h13a2 2 0 0 0 2-2v-5"/></svg></span>`;
  link.querySelector('.paper-name').textContent = doc.title;
  return link;
}
export async function mount(root,tab,owner,force = false) {
  root.className = 'paper-panel';
  root.textContent = 'Loading documents…';
  let docs;
  try {
    const all = await load(owner,force);
    docs = all.filter(d => d.placement === tab || d.placement === 'both');
  } catch {
    root.innerHTML = '<p>Could not load documents. <button class="btn btn-outline btn-sm">Retry</button></p>';
    root.querySelector('button').onclick = () => mount(root,tab,owner,true);
    return;
  }
  if (!root.isConnected) return;
  if (!docs.length) {
    root.textContent = tab === 'resources' ? 'No resources published yet.' : '';
    return;
  }
  root.innerHTML = `<div class="paper-head">
      <input type="search" placeholder="Search documents" aria-label="Search documents by name" autocomplete="off">
      <span role="status"></span>
    </div>
    <section class="paper-pins"><h4><i class="fas fa-thumbtack" aria-hidden="true"></i> Pinned</h4><div></div></section>
    <section><h4>Documents</h4><div></div></section>`;
  const search = root.querySelector('input');
  const sections = [...root.querySelectorAll('section')];
  const rows = docs.map(doc => {
    const el = card(doc);
    sections[doc.pinned ? 0 : 1].querySelector('div').append(el);
    return { el, title:doc.title.toLowerCase() };
  });
  search.oninput = () => {
    const terms = search.value.toLowerCase().trim().split(/\s+/);
    let total = 0;
    for (const row of rows) {
      row.el.hidden = !terms.every(w => row.title.includes(w));
      if (!row.el.hidden) total++;
    }
    for (const section of sections) section.hidden = !section.querySelector('a:not([hidden])');
    root.querySelector('[role=status]').textContent = total ? total + (total === 1 ? ' PDF' : ' PDFs') : 'No matches';
  };
  search.oninput();
}

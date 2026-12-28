const endpoint = '/api/push/announce';
const views = new WeakMap();
const when = new Intl.DateTimeFormat('en-IN', {dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Kolkata'});
const composer = `
  <form class="form-card">
    <h3>Announce</h3>
    <p>Publish to all students and send a push notification to subscribed devices.</p>
    <label>Title<input required name="subject" maxlength="100" placeholder="e.g. Mock test schedule"></label>
    <label>Message<textarea name="message" required rows="3" maxlength="500" placeholder="Write an announcement"></textarea></label>
    <label>Link (optional)<input name="url" type="url" maxlength="2048" placeholder="https://…"></label>
    <button class="btn btn-gold">Publish &amp; send push</button>
  </form>`;

function pushSummary(item) {
  if (item.pushState === 'disabled') return 'Published · Push disabled. Configure VAPID keys to resend.';
  if (item.pushState === 'sending') return 'Sending push…';
  if (item.pushState === 'failed') return 'Push interrupted. Some devices may have received it.';
  if (!item.sent && !item.failed) return 'Published · No subscribed devices';
  return 'Last push · ' + item.sent + ' accepted · ' + item.failed + ' failed';
}

export function mount(root, admin) {
  if (views.has(root) && root.querySelector('.ann-board')) return views.get(root)();
  root.innerHTML = `
    <style>
      .ann-board { max-width:820px; margin:auto; overflow-wrap:anywhere; }
      .ann-board [hidden] { display:none!important; }
      .ann-board form { display:grid; gap:13px; margin-bottom:24px; }
      .ann-board label { font-weight:600; font-size:14px; }
      .ann-board :is(input:not([type=checkbox]),textarea) { display:block; width:100%; margin-top:5px; font-size:16px; }
      .ann-board form button { justify-self:start; }
      .ann-board :is(p,small,time) { color:var(--text-sec); font-size:13px; line-height:1.6; }
      .ann-board h3 { font-size:18px; margin-right:auto; }
      .ann-board header,.ann-actions { display:flex; align-items:center; gap:10px; flex-wrap:wrap; }
      .ann-board article { border:1px solid var(--border); border-left:3px solid var(--gold); border-radius:12px; margin:12px 0; padding:16px; background:var(--bg-card,#fff); }
      .ann-board article h4 { flex:1; min-width:0; font-size:16px; }
      .ann-board article p { white-space:pre-wrap; font-size:15px; color:var(--text); margin:8px 0; }
      .ann-board article a { display:inline-block; color:var(--text); font-size:14px; text-decoration:underline; text-underline-offset:3px; }
      .ann-board article input { width:19px; height:19px; margin:0; accent-color:var(--gold); }
      .ann-actions { justify-content:space-between; margin-top:12px; padding-top:10px; border-top:1px solid var(--border); }
      .ann-board [role=status]:not(:empty) { padding:10px 12px; margin:10px 0; background:var(--gold-pale); border-radius:8px; }
      .ann-board button:disabled { opacity:.55; cursor:default; }
      .ann-board .ann-more { margin:auto; display:flex; }
    </style>
    <div class="ann-board">
      ${admin ? composer : ''}
      <header>
        <h3>${admin ? 'Announcement history' : 'Announcement'}</h3>
        <button class="btn btn-outline btn-sm">Refresh</button>
        ${admin ? '<button class="btn btn-ghost btn-sm" disabled>Clear selected</button><button class="btn btn-red btn-sm" disabled>Clear all</button>' : ''}
      </header>
      <p role="status"></p>
      <div class="ann-list"></div>
      <button class="btn btn-outline ann-more" hidden>Load older announcements</button>
    </div>`;
  const board = root.querySelector('.ann-board');
  const [refresh,selected,clearAll] = board.querySelectorAll('header button');
  const form = board.querySelector('form');
  const status = board.querySelector('[role=status]');
  const list = board.querySelector('.ann-list');
  const more = board.querySelector('.ann-more');
  const checked = new Set();
  let newest, oldest, busy = false, pending = false, timer;

  function controls() {
    if (!admin) return;
    selected.disabled = busy || !checked.size;
    selected.textContent = checked.size ? 'Clear selected (' + checked.size + ')' : 'Clear selected';
    clearAll.disabled = busy || !newest;
  }

  function card(item) {
    const row = document.createElement('article');
    row.innerHTML = '<header><h4></h4></header><time></time><p></p>';
    row.querySelector('h4').textContent = item.title;
    const date = row.querySelector('time');
    date.dateTime = item.createdAt;
    date.textContent = when.format(new Date(item.createdAt)) + ' IST';
    row.querySelector('p').textContent = item.body;
    if (item.url) {
      const link = document.createElement('a');
      link.href = item.url;
      link.textContent = 'Open link · ' + link.hostname + ' ↗';
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      row.append(link);
    }
    if (admin) {
      const check = document.createElement('input');
      check.type = 'checkbox';
      check.setAttribute('aria-label','Select ' + item.title);
      check.onchange = () => {
        if (check.checked) checked.add(item._id);
        else checked.delete(item._id);
        controls();
      };
      row.querySelector('header').prepend(check);
      const actions = document.createElement('div');
      actions.className = 'ann-actions';
      actions.innerHTML = '<small></small><button class="btn btn-ghost btn-sm">Resend push</button>';
      actions.querySelector('small').textContent = pushSummary(item);
      const resend = actions.querySelector('button');
      resend.disabled = item.pushState === 'sending';
      resend.onclick = () => {
        if (confirm('Send “' + item.title + '” again to all subscribed devices?')) {
          run(async () => {
            await api(endpoint + '/' + item._id + '/resend',{method:'POST'});
            return 'Push requested again. The original announcement is unchanged.';
          });
        }
      };
      row.append(actions);
    }
    return row;
  }

  async function run(action, append = false, quiet = false) {
    if (!board.isConnected) return;
    if (busy) { if (!admin) pending = true; return; }
    clearTimeout(timer);
    busy = true;
    board.setAttribute('aria-busy','true');
    refresh.disabled = more.disabled = true;
    if (form) for (const field of form.elements) field.disabled = true;
    controls();
    let note = quiet ? status.textContent : '';
    status.textContent = quiet ? note : action ? 'Saving…' : 'Loading announcements…';
    try {
      if (action) note = await action();
      const data = await api(endpoint + (append ? '?before=' + oldest : ''));
      if (!board.isConnected) return;
      if (!append) {
        list.replaceChildren();
        checked.clear();
        newest = data.items[0]?._id;
      }
      for (const item of data.items) {
        list.append(card(item));
        oldest = item._id;
      }
      more.hidden = !data.more;
      if (!newest) list.innerHTML = '<article><p>No announcements yet.</p></article>';
      status.textContent = note;
      if (admin && !append && data.items.some(i => i.pushState === 'sending')) {
        timer = setTimeout(() => {
          if (!checked.size && root.classList.contains('active') &&
              !board.querySelector('form :focus')) run(null,false,true);
        },3000);
      }
    } catch (e) {
      status.textContent = [note,e.message || 'Could not update announcements. Try Refresh.'].filter(Boolean).join(' ');
    } finally {
      busy = false;
      board.removeAttribute('aria-busy');
      refresh.disabled = more.disabled = false;
      if (form) for (const field of form.elements) field.disabled = false;
      controls();
      if (pending) { pending = false; run(); }
    }
  }
  if (admin) {
    let requestId;
    form.oninput = () => { requestId = null; };
    form.onsubmit = event => {
      event.preventDefault();
      const fields = form.elements;
      const title = fields.subject.value.trim(), body = fields.message.value.trim(), url = fields.url.value.trim();
      if (!title || !body) { status.textContent = 'Enter a title and message.'; return; }
      requestId ||= crypto.randomUUID?.() || Array.from(crypto.getRandomValues(new Uint8Array(16)), n => n.toString(16).padStart(2,'0')).join('');
      run(async () => {
        const data = await api(endpoint,{method:'POST',body:JSON.stringify({title,body,url,requestId})});
        form.reset();
        requestId = null;
        return data.pushState === 'disabled' ? 'Published. Push is disabled until VAPID keys are set.' : 'Published to Announcement.';
      });
    };
    function clear(all) {
      const count = all ? 'all announcements, including older pages' : checked.size + (checked.size === 1 ? ' selected announcement' : ' selected announcements');
      if (!confirm('Permanently clear ' + count + ' from both portals? This cannot recall pushes already sent.')) return;
      const body = JSON.stringify(all ? {all:true,through:newest} : {ids:[...checked]});
      run(async () => {
        const data = await api(endpoint,{method:'DELETE',body});
        return 'Cleared ' + data.deleted + (data.deleted === 1 ? ' announcement.' : ' announcements.');
      });
    }
    selected.onclick = () => clear(false);
    clearAll.onclick = () => clear(true);
  }
  refresh.onclick = () => run();
  more.onclick = () => run(null,true);
  views.set(root,() => run());
  return run();
}

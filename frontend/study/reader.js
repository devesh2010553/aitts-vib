// One small public collection, fetched only on opening Study Hub.
let collection;
const normal = value => value.normalize('NFKC').toLowerCase()
  .replace(/([a-z])\s*\/\s*([a-z])\b/g, '$1$2').replace(/[₋−–-]/g, ' ').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

function near(word, term) {
  if (word.length < term.length) return near(term, word);
  if (word.length - term.length > 1) return false;
  let i = 0;
  while (i < term.length && word[i] === term[i]) i++;
  if (word.length !== term.length) return word.slice(i + 1) === term.slice(i);
  return word.slice(i + 1) === term.slice(i + 1) ||
    (word[i] === term[i+1] && word[i+1] === term[i] && word.slice(i+2) === term.slice(i+2));
}

function score(entry, query) {
  if (entry.heading.includes(query)) return entry.mode === 'checks' ? 3 : 4;
  if (entry.terms.includes(query)) return 3;
  let rank = 2;
  for (const term of query.split(' ')) {
    if (entry.terms.includes(term)) continue;
    if (term.length < 5 || !entry.words.some(w => near(w, term))) return 0;
    rank = 1;
  }
  return rank;
}

function node(tag, text, cls) {
  const element = document.createElement(tag);
  if (text != null) element.textContent = text;
  if (cls) element.className = cls;
  return element;
}

function button(label, action) {
  const el = node('button', label);
  el.type = 'button';
  el.onclick = action;
  return el;
}

export async function mount(root, showSaved) {
  root.innerHTML = '<p role="status">Opening study notes…</p>';
  if (!collection) {
    collection = fetch('/study/chapters.json').then(response => {
      if (!response.ok) throw new Error();
      return response.json();
    }).catch(error => { collection = null; throw error; });
  }
  let chapters;
  try {
    chapters = await collection;
  } catch {
    root.replaceChildren(node('p','Connect once to download study notes.'), button('Retry', () => mount(root, showSaved)));
    if (showSaved) root.append(button('Saved questions', showSaved));
    return;
  }
  if (!root.isConnected) return;
  const subjects = [...new Set(chapters.map(c => c.subject))];
  const entries = [];
  function indexEntry(chapter, mode, index, title, content) {
    const heading = normal(title);
    const terms = normal([chapter.subject, chapter.title, title, content].join(' '));
    entries.push({ chapter, mode, index, title, heading, terms, words: terms.split(' ') });
  }
  for (const chapter of chapters) {
    indexEntry(chapter,'topics',0,chapter.title,chapter.keywords + ' ' + chapter.sections[0].notes.join(' '));
    chapter.sections.slice(1).forEach((topic,i) => {
      const names = (topic.structures || []).map(s => s.name);
      indexEntry(chapter,'topics',i+1,topic.title,[...topic.notes,...names].join(' '));
    });
    (chapter.sheet || []).forEach((row,i) => indexEntry(chapter,'sheet',i,row.label,row.value + ' ' + row.when));
    chapter.checks.forEach((row,i) => indexEntry(chapter,'checks',i,row.question,row.answer));
  }
  let current = chapters[0];
  root.classList.add('hub');
  root.innerHTML = `
    <div class="hub-top"><h2>Study Hub</h2></div>
    <div class="hub-search">
      <input type="search" autocomplete="off" placeholder="Search topics, formulas and reactions" aria-label="Search all study notes">
      <div class="hub-matches" hidden></div>
    </div>
    <div class="hub-subjects" aria-label="Subjects"></div>
    <div class="hub-filters">
      <select aria-label="Class"><option value="11">Class 11</option><option value="12">Class 12</option></select>
      <select aria-label="Chapter"></select>
    </div>
    <article class="study-page">
      <h3></h3><small class="study-scope"></small>
      <div class="study-modes" role="group" aria-label="Revision view"></div>
      <div class="study-body"></div>
      <details class="study-sources"><summary>References</summary><div></div></details>
    </article>`;
  const top = root.querySelector('.hub-top');
  if (showSaved) {
    const direct = node('a','Open standalone');
    direct.href = '/aittsstudyhub';
    top.append(direct,button('Saved questions',showSaved));
  }
  const input = root.querySelector('input');
  const matches = root.querySelector('.hub-matches');
  const tabs = root.querySelector('.hub-subjects');
  const [grade, picker] = root.querySelectorAll('select');
  const article = root.querySelector('article');
  const modes = root.querySelector('.study-modes');
  const body = root.querySelector('.study-body');
  const labels = {topics:'Topics', sheet:'Quick sheet', checks:'Self-check'};

  function reveal(target) {
    target.scrollIntoView({block:'start'});
    target.focus({preventScroll:true});
  }

  function topics(active) {
    const intro = current.sections[0];
    for (const note of intro.notes) body.append(node('p',note,'study-intro'));
    if (current.plot) body.append(graph(current.plot));
    const list = node('div',null,'study-topics');
    body.append(list);
    const sections = current.sections.slice(1);
    for (const [i, topic] of sections.entries()) {
      const section = node('details');
      section.append(node('summary',topic.title));
      if (topic.structures) {
        const diagrams = node('div',null,'study-diagrams');
        for (const structure of topic.structures) {
          const figure = node('figure');
          const img = node('div',null,'study-structure');
          img.setAttribute('role','img');
          img.setAttribute('aria-label','Skeletal structure of ' + structure.name);
          // The chemistry atlas has four columns and ten rows.
          const column = structure.index % 4;
          const row = Math.floor(structure.index / 4);
          img.style.backgroundPosition = (column / 3 * 100) + '% ' + (row / 9 * 100) + '%';
          figure.append(img,node('figcaption',structure.name));
          diagrams.append(figure);
        }
        section.append(diagrams);
      }
      for (const note of topic.notes) section.append(node('p',note));
      section.open = active === i+1;
      list.append(section);
    }
    if (active) reveal(list.children[active-1].querySelector('summary'));
  }

  function quickSheet(active) {
    const list = node('dl',null,'study-rules');
    for (const [i, row] of current.sheet.entries()) {
      const item = node('div');
      item.tabIndex = -1;
      const description = node('dd');
      description.append(node('strong',row.value),node('span',row.when));
      item.append(node('dt',row.label),description);
      if (active === i) item.classList.add('study-match');
      list.append(item);
    }
    body.append(list);
    if (active != null) reveal(list.children[active]);
  }

  function checks(active) {
    for (const check of current.checks) {
      const card = node('div',null,'study-question');
      card.tabIndex = -1;
      const answer = node('details');
      answer.append(node('summary','Show reasoning'),node('p',check.answer));
      card.append(node('p',check.question,'hub-prompt'),answer);
      body.append(card);
    }
    if (active != null) reveal(body.children[active]);
  }

  const render = {topics, sheet:quickSheet, checks};
  function selectMode(mode, active) {
    for (const tab of modes.children) tab.setAttribute('aria-pressed',tab.dataset.mode === mode);
    body.replaceChildren();
    render[mode](active ?? (mode === 'topics' ? 0 : null));
  }
  function openChapter(chapter, mode = 'topics', active) {
    current = chapter;
    grade.value = String(chapter.grade);
    [...tabs.children].forEach(b => b.setAttribute('aria-pressed', b.textContent === chapter.subject));
    const choices = chapters.filter(c => c.subject === chapter.subject && c.grade === chapter.grade);
    picker.replaceChildren(...choices.map(c => new Option(c.title, chapters.indexOf(c))));
    picker.value = chapters.indexOf(chapter);
    article.querySelector('h3').textContent = chapter.title;
    article.querySelector('.study-scope').textContent = chapter.scope || '';
    const refs = article.querySelector('.study-sources');
    refs.open = false;
    refs.querySelector('div').replaceChildren(...chapter.sources.map(s => node('p',s)));
    modes.replaceChildren();
    for (const [key,label] of Object.entries(labels)) {
      if (key === 'sheet' && !chapter.sheet?.length) continue;
      const control = button(label,() => selectMode(key));
      control.dataset.mode = key;
      modes.append(control);
    }
    selectMode(mode, active);
    if (mode === 'topics' && active === 0) {
      modes.firstElementChild.focus({preventScroll:true});
      article.scrollIntoView({block:'start'});
    }
  }
  const choose = subject => openChapter(chapters.find(c => c.subject === subject && c.grade === Number(grade.value))
    || chapters.find(c => c.subject === subject));
  for (const subject of subjects) tabs.append(button(subject, () => choose(subject)));
  grade.onchange = () => choose(current.subject);
  picker.onchange = () => openChapter(chapters[picker.value]);
  function closeMatches() {
    matches.hidden = true;
    matches.replaceChildren();
  }
  input.oninput = () => {
    closeMatches();
    const query = normal(input.value);
    if (!query) return;
    const hits = entries.map(entry => ({...entry, rank: entry.heading === query ? 5 : score(entry,query)}))
      .filter(hit => hit.rank).sort((a,b) => b.rank - a.rank);
    matches.hidden = false;
    if (!hits.length) matches.append(node('p','No matching notes yet. Try a shorter topic name.'));
    const fragment = document.createDocumentFragment();
    for (const hit of hits) {
      const c = hit.chapter;
      const item = button(hit.title, () => {
        input.value = '';
        closeMatches();
        openChapter(c, hit.mode, hit.index);
      });
      item.append(node('small', [hit.title === c.title ? c.subject : c.title, 'Class ' + c.grade, labels[hit.mode]].join(' · ')));
      fragment.append(item);
    }
    matches.append(fragment);
  };
  input.onfocus = input.oninput;
  root.onkeydown = e => {
    if (e.key === 'Escape') closeMatches();
    if (e.target === input && e.key === 'Enter') matches.querySelector('button')?.click();
  };
  root.onfocusout = e => {
    if (!root.querySelector('.hub-search')?.contains(e.relatedTarget)) closeMatches();
  };
  openChapter(current);
  const status = showSaved ? node('small') : document.getElementById('availability');
  if (showSaved) root.append(status);
  if (status) offlineStatus(status);
}

// Saving is optional and never delays reading. Cache only the public reader.
let saving;
async function offlineStatus(status) {
  if (!('serviceWorker' in navigator)) {
    status.textContent = 'Offline storage unavailable';
    return;
  }
  if (!saving) {
    saving = new Promise((resolve, reject) => {
      const channel = new MessageChannel();
      const timer = setTimeout(() => { channel.port1.close(); reject(); }, 30000);
      channel.port1.onmessage = event => {
        clearTimeout(timer);
        channel.port1.close();
        if (event.data) resolve(); else reject();
      };
      navigator.serviceWorker.ready.then(registration => {
        registration.active.postMessage('cache-study', [channel.port2]);
      }).catch(reject);
    });
  }
  status.textContent = 'Saving notes on this device…';
  try {
    await saving;
    status.textContent = 'Ready offline · Bookmark /aittsstudyhub';
  } catch {
    saving = null;
    status.textContent = 'Offline copy unavailable · Reopen online to retry';
  }
}

// Fixed axes make the effect of changing one parameter visible.
function graph(kind) {
  const plots = {
    projectile: {
      label: 'Launch angle (degrees)', min: 5, max: 85, initial: 45,
      bounds:[0,40,0,20], axes:['x (m)','y (m)'],
      caption:'Level ground, u = 20 m/s, g = 10 m/s², no drag. Compare 30° and 60°.',
      curve(angle) {
        const t = angle * Math.PI / 180;
        const range = 40 * Math.sin(2*t);
        const peak = 20 * Math.sin(t)**2;
        return {end:range, y:x => x*Math.tan(t) - x*x/(80*Math.cos(t)**2),
          result:angle + '° · Range ' + range.toFixed(2) + ' m · Height ' + peak.toFixed(2) + ' m'};
      }
    },
    kinetics: {
      label:'First-order half-life (minutes)', min:2, max:20, initial:10,
      bounds:[0,40,0,1], axes:['t (min)','Aₜ / A₀'],
      caption:'The vertical axis is the fraction remaining. Follow the curve to half its starting height.',
      curve(half) {
        return {y:x => 2**(-x/half), result:half + ' min · k = ' + (Math.LN2/half).toFixed(4) + ' min⁻¹'};
      }
    },
    quadratic: {
      label:'Constant term c', min:-4, max:4, initial:-1,
      bounds:[-3,3,-5,10], axes:['x','f(x)'],
      caption:'For f(x) = x² + c, move the vertex through the x-axis. Watch the number of real roots change.',
      curve(c) {
        return {y:x => x*x+c, result:'c = ' + c + ' · D = ' + (-4*c) + ' · ' +
          (c > 0 ? 'No real roots' : c === 0 ? 'Repeated root at 0' : 'Roots ≈ ±' + Math.sqrt(-c).toFixed(2))};
      }
    }
  };
  const plot = plots[kind];
  const fig = node('figure');
  const label = node('label',plot.label);
  const range = node('input');
  range.type = 'range';
  range.min = plot.min;
  range.max = plot.max;
  range.value = plot.initial;
  label.append(range);
  const canvas = node('canvas');
  canvas.width = 1000;
  canvas.height = 540;
  const output = node('output');
  fig.append(node('figcaption',plot.caption),canvas,label,output);
  const ctx = canvas.getContext('2d');
  const [left,right,bottom,top] = plot.bounds;
  const px = x => 88 + 862*(x-left)/(right-left);
  const py = y => 450 - 392*(y-bottom)/(top-bottom);
  function draw() {
    const curve = plot.curve(Number(range.value));
    output.textContent = curve.result;
    canvas.setAttribute('aria-label',plot.caption + ' ' + curve.result);
    ctx.fillStyle = '#faf8f0';
    ctx.fillRect(0,0,1000,540);
    ctx.fillStyle = '#27332f';
    ctx.font = '30px sans-serif';
    ctx.textAlign = 'center';
    for (let i=0;i<=4;i++) {
      const x = left+(right-left)*i/4;
      const y = bottom+(top-bottom)*i/4;
      ctx.strokeStyle = '#ccc8b9';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(px(x),58); ctx.lineTo(px(x),450);
      ctx.moveTo(88,py(y)); ctx.lineTo(950,py(y));
      ctx.stroke();
      ctx.fillText(x,px(x),486);
      ctx.fillText(y,42,py(y)+10);
    }
    ctx.fillText(plot.axes[0],520,527);
    ctx.fillText(plot.axes[1],110,35);
    ctx.strokeStyle = '#39413a';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(px(0),58); ctx.lineTo(px(0),450);
    ctx.moveTo(88,py(0)); ctx.lineTo(950,py(0));
    ctx.stroke();
    ctx.save();
    ctx.beginPath();
    ctx.rect(86,56,868,398);
    ctx.clip();
    ctx.beginPath();
    ctx.strokeStyle = '#006951';
    ctx.lineWidth = 7;
    for (let i=0;i<=320;i++) {
      const x = left + ((curve.end ?? right)-left)*i/320;
      ctx.lineTo(px(x),py(curve.y(x)));
    }
    ctx.stroke();
    ctx.restore();
  }
  range.oninput = draw;
  draw();
  return fig;
}

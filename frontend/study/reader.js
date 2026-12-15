// One small public collection, fetched only on opening Study Hub.
let collection;
const normal = value => value.normalize('NFKC').toLowerCase()
  .replace(/[₋−–-]/g, ' ').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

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
  if (entry.heading.includes(query)) return 4;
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
  const entries = chapters.flatMap(chapter => chapter.sections.map((s, index) => {
    const heading = normal(index ? s.title : chapter.title);
    const terms = normal([chapter.subject, chapter.title, s.title, ...s.notes,
      index ? '' : chapter.keywords].join(' '));
    return { chapter, index, heading, terms, words: terms.split(' ') };
  }));
  let current = chapters[0];
  root.classList.add('hub');
  root.innerHTML = `
    <div class="hub-top"><h2>Study Hub</h2></div>
    <div class="hub-search">
      <input type="search" autocomplete="off" placeholder="Search all chapters, formulas or topics" aria-label="Search all study notes">
      <div class="hub-matches" hidden></div>
    </div>
    <div class="hub-subjects" aria-label="Subjects"></div>
    <div class="hub-filters">
      <select aria-label="Class"><option value="11">Class 11</option><option value="12">Class 12</option></select>
      <select aria-label="Chapter"></select>
    </div>
    <div class="hub-layout"><nav aria-label="Chapter sections"></nav><article></article></div>`;
  const top = root.querySelector('.hub-top');
  if (showSaved) top.append(button('Saved questions',showSaved));
  const input = root.querySelector('input');
  const matches = root.querySelector('.hub-matches');
  const tabs = root.querySelector('.hub-subjects');
  const [grade, picker] = root.querySelectorAll('select');
  const nav = root.querySelector('nav');
  const article = root.querySelector('article');

  function jump(target) {
    target.open = true;
    target.scrollIntoView({block:'start'});
    target.querySelector('summary').focus({preventScroll:true});
  }
  function openChapter(chapter, section) {
    current = chapter;
    grade.value = String(chapter.grade);
    [...tabs.children].forEach(b => b.setAttribute('aria-pressed', b.textContent === chapter.subject));
    const choices = chapters.filter(c => c.subject === chapter.subject && c.grade === chapter.grade);
    picker.replaceChildren(...choices.map(c => new Option(c.title, chapters.indexOf(c))));
    picker.value = chapters.indexOf(chapter);
    article.replaceChildren(node('h3', chapter.title));
    nav.replaceChildren();
    function panel(title) {
      const el = node('details');
      el.append(node('summary',title));
      article.append(el);
      nav.append(button(title, () => jump(el)));
      return el;
    }
    const panels = chapter.sections.map((s,i) => {
      const el = panel(s.title);
      el.open = i === 0 || i === section;
      for (const note of s.notes) el.append(node('p',note));
      return el;
    });
    if (chapter.plot) panels[0].append(graph(chapter.plot));
    const checks = panel('Self-check');
    for (const check of chapter.checks) {
      const reveal = node('details');
      reveal.append(node('summary','Show reasoning'),node('p',check.answer));
      checks.append(node('p', check.question, 'hub-prompt'), reveal);
    }
    const sources = panel('References');
    for (const source of chapter.sources) sources.append(node('p',source));
    if (section != null) jump(panels[section]);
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
    const hits = entries.map(entry => ({...entry, rank: score(entry,query)}))
      .filter(hit => hit.rank).sort((a,b) => b.rank - a.rank);
    matches.hidden = false;
    if (!hits.length) matches.append(node('p','No matching notes yet. Try a shorter topic name.'));
    for (const hit of hits) {
      const c = hit.chapter;
      const label = c.title + ' · ' + c.sections[hit.index].title;
      const item = button(label, () => {
        input.value = '';
        closeMatches();
        openChapter(c, hit.index);
      });
      item.append(node('small', c.subject + ' · Class ' + c.grade));
      matches.append(item);
    }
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
  if (showSaved) {
    const offline = node('a','Open the offline reader');
    offline.href = '/study/index.html';
    root.append(offline);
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

// Personal data lives on this device, in separate keys per signed-in account.
const Study = (() => {
  const byId = id => document.getElementById(id);
  const userId = () => S.user?.id || qtUserKey();
  const key = name => 'aitts.study.' + encodeURIComponent(userId()) + '.' + name;
  const exams = {main1:'JEE Main · Session 1', main2:'JEE Main · Session 2', advanced:'JEE Advanced', neet:'NEET UG', personal:'Custom exam'};
  let dates = {};
  let timer;
  let session;

  function read(name, fallback) {
    try { return JSON.parse(localStorage.getItem(key(name))) ?? fallback; }
    catch { return fallback; }
  }
  function write(name, value) {
    try {
      localStorage.setItem(key(name), JSON.stringify(value));
      return true;
    } catch {
      toast('Browser storage unavailable. Changes could not be saved.','error');
      return false;
    }
  }
  function countdown() {
    clearTimeout(timer);
    if (!S.user) return;
    const target = read('target',{});
    const label = byId('exam-countdown');
    label.textContent = 'Set exam countdown';
    if (!target.exam) return;
    const date = target.exam === 'personal' ? target.date : dates[target.exam];
    label.textContent = exams[target.exam] + ' · ';
    if (!date) {
      label.textContent += 'Date pending';
      return;
    }
    // The configured day starts at midnight IST, independent of device timezone.
    const midnight = Date.parse(date + 'T00:00:00+05:30');
    const delta = midnight - Date.now();
    const days = Math.ceil(delta / 86400000);
    const display = new Date(midnight).toLocaleDateString('en-IN',{timeZone:'Asia/Kolkata', day:'numeric', month:'short', year:'numeric'});
    label.textContent += display + ' · ' + (days < 0 ? 'Passed' : days === 0 ? 'Today' : days === 1 ? 'Tomorrow' : days + ' days left');
    if (days >= 0) timer = setTimeout(countdown, delta - (days - 1) * 86400000 + 50);
  }
  function init() {
    if (session !== userId()) {
      session = userId();
      byId('dash-tab-study').replaceChildren();
      if (byId('dash-tab-study').classList.contains('active')) open();
    }
    const target = read('target',{});
    const select = byId('study-exam');
    const date = byId('study-date');
    select.value = target.exam || '';
    date.value = target.date || '';
    select.onchange = () => {
      date.hidden = select.value !== 'personal';
      date.required = !date.hidden;
    };
    select.onchange();
    byId('study-settings').onsubmit = e => {
      e.preventDefault();
      if (write('target',{exam:select.value,date:date.value})) {
        countdown();
        toast('Countdown saved on this device','success');
      }
    };
    countdown();
  }
  function reset(remove) {
    clearTimeout(timer);
    if (remove) {
      try { for (const name of ['target','saved']) localStorage.removeItem(key(name)); } catch {}
    }
    session = null;
    byId('dash-tab-study').replaceChildren();
    byId('an-modal')?.remove();
    byId('analysis-items').replaceChildren();
    byId('study-settings').reset();
    byId('exam-countdown').textContent = '';
  }
  const header = () => document.querySelector('#page-dashboard .sticky-nav');
  let observer;
  function mountPoint() {
    if (!observer && window.ResizeObserver) {
      observer = new ResizeObserver(() => {
        byId('dash-tab-study').style.setProperty('--study-offset', header().offsetHeight + 'px');
      });
      observer.observe(header());
    }
    const el = document.createElement('div');
    el.className = 'hub';
    byId('dash-tab-study').replaceChildren(el);
    return el;
  }
  async function open() {
    const el = mountPoint();
    el.textContent = 'Opening Study Hub…';
    try {
      const reader = await import('/study/reader.js');
      if (el.isConnected) await reader.mount(el,saved);
    } catch {
      el.innerHTML = '<p>Unable to open the reader.</p><button>Retry</button><button>Saved questions</button>';
      el.firstElementChild.nextElementSibling.onclick = open;
      el.lastElementChild.onclick = saved;
    }
  }
  function resultLabel(a) {
    if (!a) return 'Pending';
    if (a.isCorrect) return 'Correct';
    return (a.selectedOption >= 0 || a.selectedOptions?.length) ? 'Wrong' : 'Skipped';
  }
  function markButton(container,test,index,answer) {
    const q = test.questions[index];
    const testId = test.testId || test._id;
    const questionId = q.questionId || q._id;
    const matches = item => item.testId === testId && item.questionId === questionId;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'study-bookmark';
    function refresh() {
      const marked = read('saved',[]).some(matches);
      button.setAttribute('aria-pressed',marked);
      button.textContent = marked ? '★ Saved' : '☆ Save question';
    }
    button.onclick = () => {
      const all = read('saved',[]);
      const item = all.find(matches);
      if (item?.note && !confirm('Remove this bookmark and its note?')) return;
      const record = {testId,questionId,number:index+1,title:test.title,subject:test.subject,
        topic:test.topic, date:new Date().toISOString(), status:resultLabel(answer), note:''};
      if (write('saved',item ? all.filter(x => !matches(x)) : [record,...all])) refresh();
    };
    refresh();
    container.append(button);
  }
  function exam(test,index) {
    const el = byId('study-mark');
    el.replaceChildren();
    markButton(el,test,index);
  }
  function analysis(container,test,result) {
    if (!test) return;
    const answers = new Map(result.answers.map(a => [a.questionId,a]));
    container.querySelectorAll('.study-slot').forEach((slot,i) =>
      markButton(slot,test,i,answers.get(test.questions[i].questionId)));
    sync(test.testId || test._id,result.answers);
  }
  function sync(testId,answers) {
    const all = read('saved',[]);
    let changed = false;
    for (const item of all) {
      if (item.testId !== testId) continue;
      const answer = answers.find(a => a.questionId === item.questionId);
      if (answer && item.status !== resultLabel(answer)) {
        item.status = resultLabel(answer);
        changed = true;
      }
    }
    if (changed) write('saved',all);
  }
  function update(item, patch) {
    const all = read('saved',[]);
    const index = all.findIndex(x => x.testId === item.testId && x.questionId === item.questionId);
    if (index < 0) return false;
    if (patch) Object.assign(all[index],patch);
    else all.splice(index,1);
    return write('saved',all);
  }
  function saved() {
    const el = mountPoint();
    el.innerHTML = `<div class="hub-top"><h2>Saved questions</h2><button>Study notes</button></div>
      <p>Saved in this browser. Connect after submission to practise with the original questions.</p>
      <div class="hub-filters"></div><div class="hub-list"></div>`;
    el.querySelector('button').onclick = open;
    const filters = el.querySelector('.hub-filters');
    const list = el.querySelector('.hub-list');
    const fields = {subject:'Subjects',topic:'Chapters',testId:'Tests',status:'Results'};
    const initial = read('saved',[]);
    for (const [field,label] of Object.entries(fields)) {
      const select = document.createElement('select');
      select.setAttribute('aria-label',label);
      select.name = field;
      select.add(new Option('All ' + label.toLowerCase(),''));
      for (const value of new Set(initial.map(item => item[field]).filter(Boolean))) {
        select.add(new Option(field === 'testId' ? initial.find(i => i.testId === value).title : value,value));
      }
      filters.append(select);
    }
    const date = document.createElement('input');
    date.type = 'date';
    date.setAttribute('aria-label','Date saved');
    filters.append(date);
    filters.onchange = render;
    function render() {
      list.replaceChildren();
      for (const item of read('saved',[])) {
        if ([...filters.querySelectorAll('select')].some(s => s.value && item[s.name] !== s.value)) continue;
        const day = new Date(item.date).toLocaleDateString('sv-SE',{timeZone:'Asia/Kolkata'});
        if (date.value && date.value !== day) continue;
        const card = document.createElement('article');
        card.innerHTML = `<h3></h3><small></small><textarea maxlength="1600" placeholder="What should I remember?" aria-label="Personal note"></textarea>
          <button>Practise</button> <button>Remove</button><div></div>`;
        card.querySelector('h3').textContent = item.title + ' · Q' + item.number;
        const meta = card.querySelector('small');
        const describe = () => meta.textContent = [item.subject,item.topic,item.status,day].filter(Boolean).join(' · ');
        describe();
        const note = card.querySelector('textarea');
        note.value = item.note;
        note.oninput = () => {
          if (update(item,{note:note.value})) item.note = note.value;
        };
        const [practice,remove] = card.querySelectorAll('button');
        remove.onclick = () => {
          if (item.note && !confirm('Remove this bookmark and its note?')) return;
          if (update(item,null)) render();
        };
        practice.onclick = async () => {
          const box = card.lastElementChild;
          practice.disabled = true;
          box.textContent = 'Opening question…';
          try {
            const data = await api('/api/results/my/' + encodeURIComponent(item.testId) +
              '?practice=' + encodeURIComponent(item.questionId));
            if (!card.isConnected) return;
            item.status = resultLabel(data.answer);
            update(item,{status:item.status});
            describe();
            showPractice(box,data.question);
          } catch (e) {
            box.textContent = e.message || 'Reconnect to try again.';
          } finally { practice.disabled = false; }
        };
        list.append(card);
      }
      if (!list.children.length) list.textContent = initial.length ? 'No questions match these filters.' : 'Select ☆ Save question in a test or its analysis.';
    }
    render();
  }
  function showPractice(box,q) {
    function addText(parent,text,image) {
      const span = document.createElement('span');
      span.textContent = text || '';
      parent.append(span);
      if (image && /^(https:\/\/|data:image\/(png|webp|jpeg|jpg|gif);base64,|\/[^/])/i.test(image)) {
        const img = document.createElement('img');
        img.alt = 'Question diagram';
        img.src = image;
        parent.append(img);
      }
    }
    box.replaceChildren();
    const title = document.createElement('p');
    addText(title,q.questionText,q.questionImage);
    box.append(title);
    const inputs = q.options.map((option,i) => {
      const label = document.createElement('label');
      const input = document.createElement('input');
      input.name = 'practice-' + q.questionId;
      input.type = q.isMultiChoice ? 'checkbox' : 'radio';
      label.append(input);
      addText(label,String.fromCharCode(65+i) + '. ' + (option.text || ''),option.imageData);
      box.append(label);
      return input;
    });
    const check = document.createElement('button');
    check.textContent = 'Check answer';
    const feedback = document.createElement('p');
    feedback.setAttribute('aria-live','polite');
    check.onclick = () => {
      if (!inputs.some(el => el.checked)) { feedback.textContent = 'Choose an answer first.'; return; }
      const ok = inputs.every((el,i) => el.checked === !!q.options[i].isCorrect);
      const correct = q.options.flatMap((o,i) => o.isCorrect ? [String.fromCharCode(65+i)] : []);
      feedback.textContent = (ok ? 'Correct. ' : 'Answer: ' + correct.join(', ') + '. ') + (q.explanation || '');
    };
    box.append(check,feedback);
  }
  return {init,reset,open,exam,analysis,sync,configure(f){ dates = f.examDates || {}; countdown(); }};
})();

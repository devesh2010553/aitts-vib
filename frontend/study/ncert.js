// NCERT English textbooks. Each volume restarts its PDF file numbers at 01.
// The displayed chapter number continues across volumes.
const books = [
  ['Physics', 11, 'keph1', 1, [
    "Units and Measurement",
    "Motion in a Straight Line",
    "Motion in a Plane",
    "Laws of Motion",
    "Work, Energy and Power",
    "System of Particles and Rotational Motion",
    "Gravitation"
  ]],
  ['Physics', 11, 'keph2', 8, [
    "Mechanical Properties of Solids",
    "Mechanical Properties of Fluids",
    "Thermal Properties of Matter",
    "Thermodynamics",
    "Kinetic Theory",
    "Oscillations",
    "Waves"
  ]],
  ['Physics', 12, 'leph1', 1, [
    "Electric Charges and Fields",
    "Electrostatic Potential and Capacitance",
    "Current Electricity",
    "Moving Charges and Magnetism",
    "Magnetism and Matter",
    "Electromagnetic Induction",
    "Alternating Current",
    "Electromagnetic Waves"
  ]],
  ['Physics', 12, 'leph2', 9, [
    "Ray Optics and Optical Instruments",
    "Wave Optics",
    "Dual Nature of Radiation and Matter",
    "Atoms",
    "Nuclei",
    "Semiconductor Electronics"
  ]],
  ['Chemistry', 11, 'kech1', 1, [
    "Some Basic Concepts of Chemistry",
    "Structure of Atom",
    "Classification of Elements and Periodicity in Properties",
    "Chemical Bonding and Molecular Structure",
    "Thermodynamics",
    "Equilibrium"
  ]],
  ['Chemistry', 11, 'kech2', 7, [
    "Redox Reactions",
    "Organic Chemistry: Some Basic Principles and Techniques",
    "Hydrocarbons"
  ]],
  ['Chemistry', 12, 'lech1', 1, [
    "Solutions",
    "Electrochemistry",
    "Chemical Kinetics",
    "The d- and f-Block Elements",
    "Coordination Compounds"
  ]],
  ['Chemistry', 12, 'lech2', 6, [
    "Haloalkanes and Haloarenes",
    "Alcohols, Phenols and Ethers",
    "Aldehydes, Ketones and Carboxylic Acids",
    "Amines",
    "Biomolecules"
  ]],
  ['Mathematics', 11, 'kemh1', 1, [
    "Sets",
    "Relations and Functions",
    "Trigonometric Functions",
    "Complex Numbers and Quadratic Equations",
    "Linear Inequalities",
    "Permutations and Combinations",
    "Binomial Theorem",
    "Sequences and Series",
    "Straight Lines",
    "Conic Sections",
    "Introduction to Three Dimensional Geometry",
    "Limits and Derivatives",
    "Statistics",
    "Probability"
  ]],
  ['Mathematics', 12, 'lemh1', 1, [
    "Relations and Functions",
    "Inverse Trigonometric Functions",
    "Matrices",
    "Determinants",
    "Continuity and Differentiability",
    "Application of Derivatives"
  ]],
  ['Mathematics', 12, 'lemh2', 7, [
    "Integrals",
    "Application of Integrals",
    "Differential Equations",
    "Vector Algebra",
    "Three Dimensional Geometry",
    "Linear Programming",
    "Probability"
  ]],
  ['Biology', 11, 'kebo1', 1, [
    "The Living World",
    "Biological Classification",
    "Plant Kingdom",
    "Animal Kingdom",
    "Morphology of Flowering Plants",
    "Anatomy of Flowering Plants",
    "Structural Organisation in Animals",
    "Cell: The Unit of Life",
    "Biomolecules",
    "Cell Cycle and Cell Division",
    "Photosynthesis in Higher Plants",
    "Respiration in Plants",
    "Plant Growth and Development",
    "Breathing and Exchange of Gases",
    "Body Fluids and Circulation",
    "Excretory Products and Their Elimination",
    "Locomotion and Movement",
    "Neural Control and Coordination",
    "Chemical Coordination and Integration"
  ]],
  ['Biology', 12, 'lebo1', 1, [
    "Sexual Reproduction in Flowering Plants",
    "Human Reproduction",
    "Reproductive Health",
    "Principles of Inheritance and Variation",
    "Molecular Basis of Inheritance",
    "Evolution",
    "Human Health and Disease",
    "Microbes in Human Welfare",
    "Biotechnology: Principles and Processes",
    "Biotechnology and its Applications",
    "Organisms and Populations",
    "Ecosystem",
    "Biodiversity and Conservation"
  ]],
];

const aliases = {
  keph101:'dimensions errors', keph102:'kinematics 1d', keph103:'kinematics 2d projectile vectors',
  keph104:'nlm newton friction', keph105:'wep energy power', keph106:'rotation com centre of mass',
  keph109:'fluids viscosity', keph205:'ktg gas', keph206:'shm harmonic',
  leph101:'electrostatics gauss', leph102:'electrostatics capacitors', leph106:'emi',
  leph107:'ac', leph108:'em waves', leph201:'mirrors lens', leph202:'interference diffraction',
  leph203:'photoelectric effect modern physics', leph204:'modern physics', leph205:'modern physics',
  kech101:'mole stoichiometry', kech106:'ionic equilibrium ph', kech202:'goc iupac isomerism',
  lech104:'transition elements d block f block', kemh106:'pnc', lemh205:'3d',
  kebo108:'cell biology', lebo104:'genetics mendel', lebo105:'genetics dna rna',
};
const normal = text => text.toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
const chapters = books.flatMap(([subject, grade, prefix, first, titles]) =>
  titles.map((title, i) => {
    const code = prefix + String(i + 1).padStart(2,'0');
    const chapter = first + i;
    const terms = normal([subject,subject === 'Mathematics' ? 'maths' : '',title,
      'class',grade,'grade'+grade,grade === 11 ? 'xi gradexi' : 'xii gradexii','chapter',chapter,'chapter'+chapter,code,aliases[code] || ''].join(' '));
    return {subject, grade, code, title, chapter, terms};
  })
);

// Links only. Opening the tab never preloads a PDF.
const revision = [
  {subject:'Physics', pages:4, key:'physics'},
  {subject:'Chemistry', pages:3, key:'chemistry'},
  {subject:'Mathematics', pages:3, key:'maths'}
];

function revisionCard({subject, pages, url}) {
  const link = document.createElement('a');
  link.href = url;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.setAttribute('aria-label','View Class 12 ' + subject + ' quick revision PDF, ' + pages + ' pages (new tab)');
  link.innerHTML = `
    <svg class="cbse-file" width="28" height="34" viewBox="0 0 28 34" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" aria-hidden="true">
      <path d="M5 2h12l8 8v20a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2Z"/><path d="M17 2v8h8M8 16h12M8 21h12M8 26h8"/>
    </svg>
    <span><strong></strong><small></small></span>
    <span class="cbse-view">View <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M14 3h7v7M21 3l-11 11M10 4H5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h13a2 2 0 0 0 2-2v-5"/>
    </svg></span>`;
  link.querySelector('strong').textContent = subject;
  link.querySelector('small').textContent = 'PDF · ' + pages + ' pages';
  return link;
}

export function showRevision(root, urls = {}) {
  const available = revision.filter(r => typeof urls[r.key] === 'string' &&
    urls[r.key].startsWith('https://res.cloudinary.com/'));
  root.querySelector('.cbse-pinned').hidden = !available.length;
  root.querySelector('.cbse-papers').replaceChildren(...available.map(r =>
    revisionCard({...r, url:urls[r.key]})));
}

export function mount(root, urls = {}) {
  root.className = 'ncert';
  root.innerHTML = `
    <section class="cbse-pinned" aria-labelledby="cbse-revision-title">
      <div class="cbse-kicker">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m14 3 7 7-2 1-2 1-4 5-1 4-9-9 4-1 5-4 1-2ZM7 17l-5 5"/></svg>
        Pinned · Class 12
      </div>
      <h4 id="cbse-revision-title">Quick Formula &amp; Concept Revision</h4>
      <div class="cbse-papers"></div>
    </section>
    <h4>NCERT Chapters</h4>
    <div class="nc-filters">
      <label class="nc-search">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/></svg>
        <input type="search" aria-label="Search NCERT chapters" placeholder="Search chapter or topic" autocomplete="off">
      </label>
      <select aria-label="NCERT class">
        <option value="">All classes</option><option value="11">Class 11</option><option value="12">Class 12</option>
      </select>
      <select aria-label="NCERT subject"><option value="">All subjects</option></select>
    </div>
    <div class="nc-info"><span role="status"></span><button type="button" hidden>Clear filters</button></div>
    <ul class="nc-list"></ul>`;
  showRevision(root, urls);
  const search = root.querySelector('input');
  const [grade, subject] = root.querySelectorAll('select');
  const clear = root.querySelector('button');
  const list = root.querySelector('ul');
  const count = root.querySelector('[role=status]');
  for (const name of new Set(chapters.map(c => c.subject))) subject.add(new Option(name,name));

  function row(c) {
    const item = document.createElement('li');
    item.innerHTML = `<div><strong></strong><small></small></div>
      <a target="_blank" rel="noopener noreferrer">Read NCERT
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M14 3h7v7M21 3l-11 11M10 4H5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h13a2 2 0 0 0 2-2v-5"/>
        </svg>
      </a>`;
    item.querySelector('strong').textContent = c.title;
    const meta = c.subject + ' · Class ' + c.grade + ' · Ch ' + c.chapter;
    item.querySelector('small').textContent = meta;
    const link = item.querySelector('a');
    link.href = 'https://ncert.nic.in/textbook/pdf/' + c.code + '.pdf';
    link.setAttribute('aria-label','Read NCERT — ' + c.title + ', ' + meta + ' (PDF, new tab)');
    return item;
  }
  const rows = chapters.map(row);
  list.replaceChildren(...rows);
  function filter() {
    const words = normal(search.value).replace(/\bclass *(11|12|xii?)\b/g, 'grade$1')
      .replace(/\bch(?:apter)? *([0-9]+)\b/g, 'chapter$1').split(' ').filter(Boolean);
    let total = 0;
    chapters.forEach((c,i) => {
      const match = (!grade.value || String(c.grade) === grade.value) &&
        (!subject.value || c.subject === subject.value) &&
        words.every(w => (/^(?:grade|chapter)?(?:[0-9]+|xii?)$/.test(w) ? c.terms.split(' ').includes(w) : c.terms.includes(w)));
      rows[i].hidden = !match;
      if (match) total++;
    });
    clear.hidden = !(search.value || grade.value || subject.value);
    count.textContent = total ? total + (total === 1 ? ' chapter' : ' chapters') + ' · English PDFs' : 'No chapters found';
    list.hidden = !total;
  }
  search.oninput = grade.onchange = subject.onchange = filter;
  clear.onclick = () => { search.value = grade.value = subject.value = ''; filter(); search.focus(); };
  filter();
}

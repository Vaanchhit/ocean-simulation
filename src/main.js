import '@fontsource-variable/inter';
import './styles.css';
import './type.css';
import { content as c } from './content.js';
import { createOcean } from './ocean/scene.js';
import { KEYS } from './ocean/timeline.js';
import { createAudio } from './audio.js';
import { mountWeather } from './weather.js';
import { mountType } from './type.js';
import { loadOptions, mountOptions, showOptionsPanel } from './options.js';

const esc = (s) =>
  String(s).replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[m]);
const metres = (n) => Math.round(n).toLocaleString('en-US');
const pad = (n) => String(n).padStart(2, '0');

// A picture, or, until there is one, a frame of film nobody has developed yet.
const frame = (image, alt, label, i = 0) =>
  image
    ? `<img src="${esc(image)}" alt="${esc(alt)}" loading="lazy" />`
    : `<span class="latent" data-leak="${i % 5}"><span>${esc(label)}</span></span>`;

// Every still is a negative printed whole: the black edge of the film shows,
// with its maker's marks and frame number, cut a little unevenly by hand.
const rebate = (n) =>
  `<span class="rebate" aria-hidden="true"><i>VAANCHHIT  5063</i><i>${n}</i><i>▸ ${n}A</i></span>`;
// The mark a photographer makes on a contact sheet: this one.
const pencil = `<svg class="pencil" viewBox="0 0 200 140" preserveAspectRatio="none" aria-hidden="true"><path pathLength="1" d="M31 22C73 4 150 3 181 31c25 24 13 74-29 92-46 19-116 15-139-14C-8 80 5 38 49 17c17-8 42-11 60-9"/></svg>`;
const defs = `<svg class="defs" width="0" height="0" aria-hidden="true">
  <filter id="filed" x="-4%" y="-4%" width="108%" height="108%"><feTurbulence type="fractalNoise" baseFrequency="0.035 0.05" numOctaves="3" seed="4"/><feDisplacementMap in="SourceGraphic" scale="7" xChannelSelector="R" yChannelSelector="G"/></filter>
  <filter id="wax" x="-10%" y="-10%" width="120%" height="120%"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="8" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="2.4"/></filter>
</svg>`;

// Each title does what it says: one is shallow in focus, one is still moving,
// one has been cut and graded.
const title = {
  stills: (t) => `<h2 class="t-focus reveal" aria-label="${esc(t)}">${[...t].map((ch, i, all) => `<span aria-hidden="true" style="--n:${(i / Math.max(1, all.length - 1)).toFixed(2)}">${esc(ch)}</span>`).join('')}</h2>`,
  motion: (t) => `<h2 class="t-motion reveal" data-t="${esc(t)}">${esc(t)}</h2>`,
  cut: (t) => {
    const two = esc(t).replace(' &amp; ', ' &amp;\n'); // the second half goes on its own line, and gets the grade
    return `<h2 class="t-cut reveal" data-t="${two}"><span>${two}</span></h2>`;
  },
};

// The page's sections, top to bottom. Each one sits at a depth from the timeline.
const SECTIONS = [
  { id: 'surface', nav: null },
  { id: 'photography', nav: 'Photography' },
  { id: 'film', nav: 'Film' },
  { id: 'editing', nav: 'Editing' },
  { id: 'about', nav: 'Contact' },
].map((s, i) => ({ ...s, zone: KEYS[i].zone, depth: KEYS[i].depth }));

// The section label carries the one structural fact: how deep you are.
// Depth already orders the sections, so there is no "01, 02".
const eyebrow = (i) =>
  `<p class="eyebrow reveal"><i class="scale" aria-hidden="true"></i><span class="depth-mark">${metres(SECTIONS[i].depth)} m</span><span>${esc(SECTIONS[i].zone)}</span></p>`;
const roles = (list) =>
  list.length > 1 ? `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}` : list.join('');
const note = (text) => (text ? `<p class="note reveal">${esc(text)}</p>` : '');

function render() {
  const [first, ...rest] = c.name.split(' ');
  document.getElementById('brand').textContent = c.name;

  document.getElementById('nav').innerHTML = SECTIONS.filter((s) => s.nav)
    .map((s) => `<a href="#${s.id}">${esc(s.nav)}<sup>${metres(s.depth)}</sup></a>`)
    .join('');

  document.getElementById('rail').innerHTML =
    `<i class="rail-mark" id="rail-mark"></i>` +
    SECTIONS.map(
      (s, i) =>
        `<a href="#${s.id}" style="top:${(i / (SECTIONS.length - 1)) * 100}%" title="${esc(s.zone)}"><span>${metres(s.depth)}</span></a>`,
    ).join('');

  document.getElementById('app').innerHTML = `${defs}
    <section id="surface" class="hero">
      <div class="wrap">
        <p class="eyebrow reveal">${esc(roles(c.roles.map((r, i) => (i ? r.toLowerCase() : r))))}</p>
        <h1 class="reveal"><span class="line">${esc(first)}</span> <span class="line">${esc(rest.join(' '))}</span></h1>
        <p class="lede reveal">${esc(c.tagline)}</p>
      </div>
      <a class="cue" href="#photography"><span aria-hidden="true"></span>Scroll to dive</a>
    </section>

    <section id="photography">
      <div class="wrap">
        ${eyebrow(1)}
        ${title.stills(c.photography.title)}
        ${note(c.photography.note)}
        <p class="lede reveal">${esc(c.photography.intro)}</p>
        <div class="stills">
          ${c.photography.items
            .map(
              (it, i) => `
            <figure class="still ${esc(it.shape)} reveal" style="--i:${i}">
              <button type="button" class="frame-btn" data-open="still" data-index="${i}" aria-label="Open ${esc(it.title)}">
                <span class="neg">${rebate(i + 11)}<span class="shot">${frame(it.image, it.title, 'Not developed yet', i)}</span></span>${pencil}
              </button>
              <figcaption>
                <b>${esc(it.title)}</b>
                <span>${esc(it.place)}, ${esc(it.year)}</span>
                ${it.meta ? `<small>${esc(it.meta)}</small>` : ''}
              </figcaption>
            </figure>`,
            )
            .join('')}
        </div>
      </div>
    </section>

    <section id="film">
      <div class="wrap">
        ${eyebrow(2)}
        ${title.motion(c.film.title)}
        ${note(c.film.note)}
        <p class="lede reveal">${esc(c.film.intro)}</p>
        <div class="films">
          ${c.film.items
            .map(
              (it, i) => `
            <button type="button" class="filmcard reveal" style="--i:${i}" data-open="film" data-index="${i}" aria-label="Play ${esc(it.title)}">
              <span class="strip"><span class="shot">${frame(it.image, it.title, 'Not in the can yet', i + 2)}</span></span>
              <span class="filmmeta">
                <b>${esc(it.title)}</b>
                <span>${esc(it.role)}, ${esc(it.year)}</span>
                <span class="run"><i class="play" aria-hidden="true"></i>${esc(it.runtime)}</span>
              </span>
            </button>`,
            )
            .join('')}
        </div>
      </div>
    </section>

    <section id="editing">
      <div class="wrap">
        ${eyebrow(3)}
        ${title.cut(c.editing.title)}
        ${note(c.editing.note)}
        <p class="lede reveal">${esc(c.editing.intro)}</p>
        <div class="editrow">
          <div class="compare reveal" id="compare" style="--split: 50%">
            <div class="neg">
              <div class="shot">
                <div class="layer after">${frame(c.editing.after, 'After the grade', 'Graded', 2)}</div>
                <div class="layer before">${frame(c.editing.before, 'Before the grade', 'Ungraded', 2)}</div>
                <svg class="handle" viewBox="0 0 12 200" preserveAspectRatio="none" aria-hidden="true"><path d="M6 -2C4 30 8 52 6 84S4 142 7 166 5 190 6 202"/></svg>
                <input type="range" min="0" max="100" value="50" aria-label="Compare before and after" />
              </div>
            </div>
          </div>
          <ul class="services reveal">
            ${c.editing.services.map((s) => `<li>${esc(s)}</li>`).join('')}
          </ul>
        </div>
      </div>
    </section>

    <section id="about" class="about">
      <div class="wrap">
        ${eyebrow(4)}
        <h2 class="reveal"><span class="line">Let’s make</span> <span class="line">something.</span></h2>
        ${note(c.about.note)}
        <div class="aboutrow">
          <div class="bio reveal">${c.about.bio.map((p) => `<p>${esc(p)}</p>`).join('')}</div>
          <div class="contact reveal">
            <a class="email" href="mailto:${esc(c.about.email)}">${esc(c.about.email)}</a>
            <div class="socials">
              ${c.about.socials.map((s) => `<a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.label)}</a>`).join('')}
            </div>
          </div>
        </div>
        <footer>
          <span>© ${new Date().getFullYear()} ${esc(c.name)}. You are ${metres(SECTIONS[4].depth)} m below where you started.</span>
          <a href="#surface">Resurface ↑</a>
        </footer>
      </div>
    </section>
  `;
}

render();

// Before / after slider
const compare = document.getElementById('compare');
compare.querySelector('input').addEventListener('input', (e) => {
  compare.style.setProperty('--split', `${e.target.value}%`);
});

// Content drifts into focus as it enters the screen
const io = new IntersectionObserver(
  (entries) => entries.forEach((en) => en.isIntersecting && en.target.classList.add('in')),
  { threshold: 0.12 },
);
document.querySelectorAll('.reveal').forEach((el) => io.observe(el));

// ---------- the ocean ----------

const body = document.body;
const $ = (id) => document.getElementById(id);
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const sections = [...document.querySelectorAll('main > section')];
const navLinks = [...document.querySelectorAll('#nav a')];
const railLinks = [...document.querySelectorAll('#rail a')];
const railMark = $('rail-mark');
const baseTitle = document.title;
const audio = createAudio();
const options = loadOptions();
body.dataset.hud = options.hud;

// Scroll position as a section number: 0 at the hero, 1 when Photography is
// centred on screen, and so on. Works whatever height each section ends up.
function sectionProgress() {
  const mid = window.scrollY + window.innerHeight / 2;
  const centres = sections.map((s) => s.offsetTop + s.offsetHeight / 2);
  centres[0] = window.innerHeight / 2;
  const lastTop = document.documentElement.scrollHeight - window.innerHeight / 2;
  centres[centres.length - 1] = Math.max(centres[centres.length - 1], lastTop);
  if (mid <= centres[0]) return 0;
  for (let i = 0; i < centres.length - 1; i++) {
    if (mid <= centres[i + 1]) return i + (mid - centres[i]) / (centres[i + 1] - centres[i]);
  }
  return centres.length - 1;
}

let ocean = null;
try {
  ocean = createOcean($('ocean'), { reducedMotion, ideas: c.ideas || [] });
  ocean.setOptions(options);
  ocean.start();
  if (import.meta.env.DEV) Object.assign(window, { __ocean: ocean, __keys: KEYS }); // for live tuning in the console
} catch (err) {
  console.error(err);
  body.classList.add('no-webgl'); // falls back to a still gradient
}

function onScroll() {
  const u = sectionProgress();
  ocean?.setProgress(u);
  body.classList.toggle('scrolled', window.scrollY > 40);
  const active = Math.round(u);
  const id = `#${sections[active]?.id}`;
  navLinks.forEach((a) => a.classList.toggle('on', a.getAttribute('href') === id));
  railLinks.forEach((a) => a.classList.toggle('on', a.getAttribute('href') === id));
  railMark.style.top = `${(u / (sections.length - 1)) * 100}%`;
}
window.addEventListener('scroll', onScroll, { passive: true });
window.addEventListener('resize', onScroll);
onScroll();

// ---------- the drop ----------

const loader = $('loader');
const DROP_HOLDS = 3900; // ms the page stays put, so the splash is seen before the scroll takes over
let dived = false;
let diveAt = 0;

let early = null; // pressed before the sea was ready: go the moment it is
function dive(withSound) {
  if (dived) return;
  if (!loader.classList.contains('ready')) {
    early = { withSound };
    if (withSound) setSound(true); // browsers only allow sound straight after a press
    return;
  }
  dived = true;
  diveAt = performance.now();
  if (withSound) setSound(true);
  loader.classList.add('gone');
  setTimeout(() => loader.remove(), 900);
  setTimeout(() => body.classList.remove('loading'), reducedMotion ? 0 : DROP_HOLDS);
  if (reducedMotion) ocean.skipDrop(true);
  else ocean.startDrop();
}

if (!ocean || location.hash || window.scrollY > 10) {
  // arriving mid-page: straight to the work
  loader.remove();
  ocean?.skipDrop(true);
  // the sea fades up once its sky has loaded, rather than showing a black one
  if (ocean) {
    body.classList.add('arriving');
    ocean.ready.then(() => body.classList.remove('arriving'));
  }
} else {
  body.classList.add('loading', 'dropping');
  // a roll of film: 36 frames, counted as the camera and the sea arrive
  let loaded = 0;
  let shownN = 0;
  let isReady = false;
  ocean.onLoad((f) => (loaded = Math.max(loaded, f)));
  const count = () => {
    const goal = isReady ? 36 : Math.min(35, Math.floor(loaded * 34));
    if (shownN < goal) $('loader-n').textContent = String(++shownN);
    if (shownN < 36) return setTimeout(count, isReady ? 16 : 40);
    loader.classList.add('ready');
    $('loader-line').textContent = 'Hold your breath';
    if (early) setTimeout(() => dive(early.withSound), 700);
  };
  count();
  ocean.ready.then(() => (isReady = true));
  $('dive').addEventListener('click', () => dive(false));
  $('dive-sound').addEventListener('click', () => dive(true));
}

// A scroll or a key: let go if it is still hanging, or skip the rest of the drop.
function impatient() {
  if (!ocean) return;
  if (!dived && loader.classList.contains('ready')) return dive(false);
  if (dived && ocean.dropRunning && performance.now() - diveAt > DROP_HOLDS) ocean.skipDrop();
}
window.addEventListener('wheel', impatient, { passive: true });
window.addEventListener('touchmove', impatient, { passive: true });
window.addEventListener('keydown', (e) => {
  if (e.target.closest?.('button, a, input')) return; // the button answers for itself
  if (['ArrowDown', 'PageDown', ' ', 'End'].includes(e.key)) impatient();
});

// Your own plunge footage, if you've added it, cut in on the moment of impact.
const plate = c.intro?.plunge
  ? Object.assign(document.createElement('video'), {
      src: c.intro.plunge,
      muted: true,
      playsInline: true,
      preload: 'auto',
      className: 'plate',
    })
  : null;
if (plate) document.body.insertBefore(plate, $('ocean').nextSibling);

ocean?.on('splash', () => audio.plop?.());
ocean?.on('impact', () => {
  audio.impact();
  if (!plate) return;
  plate.currentTime = c.intro.plungeIn || 0;
  plate.play().catch(() => {});
  plate.classList.add('on');
  setTimeout(() => plate.classList.remove('on'), Math.max(0.3, (c.intro.plungeLength || 1.4) - 0.5) * 1000);
});
ocean?.on('landed', () => body.classList.remove('dropping'));
ocean?.on('surface', () => audio.gasp());
ocean?.on('puff', (n) => audio.bubbles(Math.min(n, 10)));
ocean?.on('beat', (k) => audio.beat(k));

// ---------- sound ----------

const soundBtn = $('sound');
function setSound(on) {
  if (on) audio.enable();
  else audio.disable();
  soundBtn.setAttribute('aria-pressed', String(on));
  soundBtn.textContent = on ? 'Sound on' : 'Sound off';
}
soundBtn.addEventListener('click', () => setSound(!audio.enabled));

// ---------- the cursor ----------

// The ocean knows where the cursor is: fish keep their distance, and under
// water it trails a thread of air.
window.addEventListener(
  'pointermove',
  (e) => ocean?.setPointer((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2),
  { passive: true },
);
document.documentElement.addEventListener('mouseleave', () => ocean?.setPointer(0, 0, false));
window.addEventListener('blur', () => ocean?.setPointer(0, 0, false));
// a click in open water lets out a little air
window.addEventListener('click', (e) => {
  if (e.target.closest('a, button, input, figure, dialog, .compare, .weather')) return;
  ocean?.puffAt((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2);
});

if (ocean) mountWeather(document.getElementById('surface'), ocean, audio);

// ---------- options (for comparing against references) ----------

if (ocean && showOptionsPanel()) {
  mountOptions(options, {
    plate: !!plate,
    onChange(o) {
      body.dataset.hud = o.hud;
      ocean.setOptions(o);
    },
    onReplay() {
      window.scrollTo({ top: 0, behavior: 'instant' });
      body.classList.add('dropping');
      diveAt = performance.now();
      ocean.startDrop();
    },
  });
}


// ---------- the viewer: a photograph or a film, full screen ----------

// It behaves the way a Mac does: the picture grows out of its place on the page
// to fill the screen, the controls get out of the way when you stop moving, and
// it goes back where it came from when you close it.
const viewer = $('viewer');
const vMedia = $('viewer-media');
const vDock = $('viewer-dock');
const EASE = 'cubic-bezier(0.32, 0.72, 0, 1)';
let vList = [];
let vIndex = 0;
let vKind = 'still';
let vTrigger = null; // the frame that opened the viewer; focus goes back to it
let vClosing = false;
let vIdle = 0;
const zoom = { k: 1, x: 0, y: 0 };

const sourceOf = (i) => document.querySelector(`[data-open="${vKind}"][data-index="${i}"] .shot`);
const RATIO = { tall: 4 / 5, wide: 3 / 2 };

// A YouTube or Vimeo address becomes a privacy-friendly embedded player.
function embedUrl(link) {
  try {
    const u = new URL(link);
    const host = u.hostname.replace(/^www\./, '');
    if (host === 'youtu.be') return `https://www.youtube-nocookie.com/embed/${u.pathname.slice(1)}?autoplay=1&rel=0`;
    if (host.endsWith('youtube.com')) {
      const id = u.searchParams.get('v') || u.pathname.split('/').pop();
      return id ? `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0` : null;
    }
    if (host.endsWith('vimeo.com')) {
      const id = u.pathname.split('/').filter(Boolean).pop();
      return /^\d+$/.test(id) ? `https://player.vimeo.com/video/${id}?autoplay=1&dnt=1` : null;
    }
  } catch {
    /* not a URL */
  }
  return null;
}

function itemMarkup(it, i) {
  if (vKind === 'film') {
    const src = it.link && embedUrl(it.link);
    if (src) return `<iframe src="${esc(src)}" title="${esc(it.title)}" allow="autoplay; fullscreen; picture-in-picture" allowfullscreen></iframe>`;
    const still = frame(it.image, it.title, 'This film hasn’t been added yet', i + 2);
    return it.link ? `${still}<a class="viewer-out" href="${esc(it.link)}" target="_blank" rel="noopener">Watch ${esc(it.title)}</a>` : still;
  }
  return it.image
    ? `<img src="${esc(it.full || it.image)}" alt="${esc(it.alt || it.title)}" draggable="false" />`
    : frame('', it.title, 'This photograph hasn’t been added yet', i);
}

function applyZoom(smooth) {
  const el = vMedia.firstElementChild;
  if (!el) return;
  const mx = ((zoom.k - 1) * el.offsetWidth) / 2;
  const my = ((zoom.k - 1) * el.offsetHeight) / 2;
  zoom.x = Math.max(-mx, Math.min(mx, zoom.x));
  zoom.y = Math.max(-my, Math.min(my, zoom.y));
  el.style.transition = smooth && !reducedMotion ? `transform 0.45s ${EASE}` : 'none';
  el.style.transform = `translate(${zoom.x}px, ${zoom.y}px) scale(${zoom.k})`;
  vMedia.classList.toggle('zoomed', zoom.k > 1.01);
}
function zoomAt(k, cx, cy, smooth) {
  k = Math.max(1, Math.min(5, k));
  const px = cx - innerWidth / 2;
  const py = cy - innerHeight / 2;
  const f = k / zoom.k;
  Object.assign(zoom, { k, x: px - (px - zoom.x) * f, y: py - (py - zoom.y) * f });
  applyZoom(smooth);
}

function showItem(dir = 0) {
  const it = vList[vIndex];
  Object.assign(zoom, { k: 1, x: 0, y: 0 });
  vMedia.classList.remove('zoomed');
  const el = document.createElement('div');
  el.className = 'viewer-item';
  const src = sourceOf(vIndex)?.querySelector('img');
  const ratio = vKind === 'film' ? (it.link && embedUrl(it.link) ? 16 / 9 : 2.39) : src?.naturalWidth ? src.naturalWidth / src.naturalHeight : RATIO[it.shape] || 1.5;
  el.style.setProperty('--ratio', ratio);
  el.innerHTML = itemMarkup(it, vIndex);
  vMedia.replaceChildren(el);
  const img = vKind === 'still' && el.querySelector('img');
  if (img) img.addEventListener('load', () => el.style.setProperty('--ratio', img.naturalWidth / img.naturalHeight));
  if (dir && !reducedMotion)
    el.animate([{ opacity: 0, transform: `translateX(${dir * 7}vw)` }, { opacity: 1, transform: 'none' }], { duration: 420, easing: EASE });
  $('viewer-title').textContent = it.title;
  $('viewer-meta').textContent = (vKind === 'film' ? [it.role, it.runtime, it.year] : [it.place, it.year, it.meta]).filter(Boolean).join(', ');
  $('viewer-count').textContent = `${vIndex + 1} of ${vList.length}`;
  viewer.querySelectorAll('.viewer-step').forEach((b) => (b.hidden = vList.length < 2));
  [...vDock.children].forEach((b, i) => b.setAttribute('aria-current', String(i === vIndex)));
  document.querySelectorAll('.shot.away').forEach((x) => x.classList.remove('away'));
  sourceOf(vIndex)?.classList.add('away'); // its place on the page is empty while it is up here
}

// from: where the picture sits on the page; returns the move that joins the two
function flight(el) {
  const from = sourceOf(vIndex)?.getBoundingClientRect();
  const to = el.getBoundingClientRect();
  if (!from || !from.width || from.bottom < 0 || from.top > innerHeight || from.right < 0 || from.left > innerWidth) return null;
  const k = from.width / to.width;
  const cut = Math.max(0, (to.height - from.height / k) / 2);
  return {
    transform: `translate(${from.left + from.width / 2 - to.left - to.width / 2}px, ${from.top + from.height / 2 - to.top - to.height / 2}px) scale(${k})`,
    clipPath: `inset(${cut}px 0 ${cut}px 0)`,
  };
}
const REST = { transform: 'none', clipPath: 'inset(0px 0 0px 0)' };

function wake() {
  viewer.classList.remove('idle');
  clearTimeout(vIdle);
  if (vKind !== 'film') vIdle = setTimeout(() => !vDock.matches(':hover') && !viewer.querySelector('.viewer-bar :focus-visible') && viewer.classList.add('idle'), 2600);
}

function openViewer(kind, index, trigger) {
  vTrigger = trigger || null;
  vKind = kind;
  vList = kind === 'film' ? c.film.items : c.photography.items;
  vIndex = index;
  vClosing = false;
  vDock.hidden = vList.length < 2;
  vDock.innerHTML = vList
    .map((it, i) => `<button type="button" data-i="${i}" aria-label="${esc(it.title)}, ${i + 1} of ${vList.length}"><span style="aspect-ratio:${kind === 'film' ? 1.6 : RATIO[it.shape] || 1.5}">${frame(it.image, '', '', kind === 'film' ? i + 2 : i)}</span></button>`)
    .join('');
  showItem();
  viewer.showModal();
  body.classList.add('viewing');
  if (ocean) ocean.paused = true; // the sea holds still behind the glass; saves the battery too
  const el = vMedia.firstElementChild;
  const from = !reducedMotion && flight(el);
  if (from) el.animate([from, REST], { duration: 620, easing: EASE });
  if (!reducedMotion) viewer.querySelector('.viewer-glass').animate([{ opacity: 0 }, { opacity: 1 }], { duration: 420, easing: 'ease-out' });
  wake();
}

async function closeViewer() {
  if (vClosing || !viewer.open) return;
  vClosing = true;
  if (document.fullscreenElement) await document.exitFullscreen().catch(() => {});
  viewer.classList.add('leaving');
  const el = vMedia.firstElementChild;
  if (zoom.k > 1) {
    Object.assign(zoom, { k: 1, x: 0, y: 0 });
    applyZoom(false);
  }
  if (el && !reducedMotion) {
    const to = flight(el) || { transform: 'translateY(6vh) scale(0.92)', opacity: 0 };
    viewer.querySelector('.viewer-glass').animate([{ opacity: 1 }, { opacity: 0 }], { duration: 380, fill: 'forwards' });
    await el.animate([{ ...REST, opacity: 1 }, to], { duration: 440, easing: EASE, fill: 'forwards' }).finished.catch(() => {});
  }
  viewer.close();
}
function step(d) {
  vIndex = (vIndex + d + vList.length) % vList.length;
  showItem(d);
  wake();
}
function fullScreen() {
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  else document.documentElement.requestFullscreen?.().catch(() => {});
}

viewer.addEventListener('close', () => {
  vMedia.replaceChildren(); // stops any playing film
  viewer.classList.remove('leaving', 'idle');
  viewer.querySelector('.viewer-glass').getAnimations().forEach((x) => x.cancel());
  clearTimeout(vIdle);
  document.querySelectorAll('.shot.away').forEach((x) => x.classList.remove('away'));
  body.classList.remove('viewing');
  if (ocean) ocean.paused = false;
  vTrigger?.focus({ preventScroll: true });
});
viewer.addEventListener('cancel', (e) => {
  e.preventDefault(); // Escape: go back the way it came, rather than vanish
  closeViewer();
});
document.querySelectorAll('[data-open]').forEach((b) =>
  b.addEventListener('click', () => openViewer(b.dataset.open, Number(b.dataset.index), b)),
);
$('viewer-close').addEventListener('click', closeViewer);
$('viewer-min').addEventListener('click', closeViewer);
$('viewer-full').addEventListener('click', fullScreen);
$('viewer-prev').addEventListener('click', () => step(-1));
$('viewer-next').addEventListener('click', () => step(1));
// on the document, so the keys still work when nothing in the viewer has focus
document.addEventListener('keydown', (e) => {
  if (!viewer.open) return;
  wake();
  if (e.key === 'ArrowLeft') step(-1);
  else if (e.key === 'ArrowRight') step(1);
  else if (e.key === 'f') fullScreen();
  else if (e.key === ' ' && !e.target.closest('button:focus-visible, a')) {
    e.preventDefault(); // the space bar closes it, as in the Finder
    closeViewer();
  }
});
viewer.addEventListener('pointermove', wake);
// the dock swells under the cursor
vDock.addEventListener('pointermove', (e) => {
  if (e.pointerType === 'touch' || reducedMotion) return;
  for (const b of vDock.children) {
    const r = b.getBoundingClientRect();
    const d = (e.clientX - r.left - r.width / 2) / 90;
    b.style.setProperty('--s', (1 + 0.75 * Math.exp(-d * d)).toFixed(3));
  }
});
vDock.addEventListener('pointerleave', () => [...vDock.children].forEach((b) => b.style.removeProperty('--s')));
vDock.addEventListener('click', (e) => {
  const i = Number(e.target.closest('button')?.dataset.i ?? -1);
  if (i >= 0 && i !== vIndex) {
    const d = i > vIndex ? 1 : -1;
    vIndex = i;
    showItem(d);
  }
});
// double-click or pinch to look closer, drag to move around; swipe for the next one, down to close
vMedia.addEventListener('dblclick', (e) => {
  if (vKind !== 'film') zoomAt(zoom.k > 1.01 ? 1 : 2.4, e.clientX, e.clientY, true);
});
vMedia.addEventListener(
  'wheel',
  (e) => {
    if (vKind === 'film') return;
    e.preventDefault();
    if (e.ctrlKey) zoomAt(zoom.k * Math.exp(-e.deltaY * 0.012), e.clientX, e.clientY);
    else if (zoom.k > 1) {
      zoom.x -= e.deltaX;
      zoom.y -= e.deltaY;
      applyZoom();
    }
  },
  { passive: false },
);
let hold = null;
vMedia.addEventListener('pointerdown', (e) => {
  if (e.target.closest('a, iframe')) return;
  hold = { x: e.clientX, y: e.clientY, x0: zoom.x, y0: zoom.y, touch: e.pointerType === 'touch', empty: e.target === vMedia };
});
vMedia.addEventListener('pointermove', (e) => {
  if (!hold || zoom.k <= 1) return;
  zoom.x = hold.x0 + e.clientX - hold.x;
  zoom.y = hold.y0 + e.clientY - hold.y;
  applyZoom();
});
window.addEventListener('pointerup', (e) => {
  if (!hold) return;
  const dx = e.clientX - hold.x;
  const dy = e.clientY - hold.y;
  const h = hold;
  hold = null;
  if (zoom.k > 1.01) return;
  if (h.empty && Math.hypot(dx, dy) < 6) return closeViewer(); // a click beside the picture closes it
  if (!h.touch) return;
  if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) step(dx < 0 ? 1 : -1);
  else if (dy > 90) closeViewer();
});

// ---------- the gauges ----------

// Sunlight falls to 1% by 200 m: the real edge of the sunlight zone.
function sunlight(depth) {
  const pct = 100 * Math.exp(-depth / 43.4);
  if (pct >= 10) return `${Math.round(pct)}%`;
  if (pct >= 0.1) return `${pct.toFixed(1)}%`;
  return depth > 1000 ? 'None' : 'Trace';
}
const mmss = (s) => `${pad(Math.floor(s / 60))}:${pad(Math.floor(s % 60))}`;
// timecode, at 24 frames a second
const timecode = (s) => `${pad(Math.floor(s / 3600))}:${pad(Math.floor(s / 60) % 60)}:${pad(Math.floor(s % 60))}:${pad(Math.floor((s % 1) * 24))}`;

const shown = {};
const els = {};
function set(id, text) {
  if (shown[id] === text) return;
  shown[id] = text;
  (els[id] ||= $(id)).textContent = text;
}
const barShown = {};
function bar(id, v) {
  const k = Math.round(v * 200) / 200;
  if (barShown[id] === k) return;
  barShown[id] = k;
  (els[id] ||= $(id)).style.transform = `scaleX(${k})`;
}

let wasUnder = false;
let heldSince = 0;
function tick(now) {
  if (ocean) {
    const s = ocean.state;
    set('depth', metres(s.depth));
    set('zone', s.zone);
    set('pressure', `${(1 + s.depth / 10).toFixed(s.depth < 100 ? 1 : 0)} atm`);
    set('temp', `${Math.round(s.temp)} °C`);
    set('light', sunlight(s.depth));

    // holding your breath: from going under until you come back up
    if (s.under !== wasUnder) {
      wasUnder = s.under;
      body.classList.toggle('under', s.under);
      if (s.under) heldSince = now;
    }
    const held = s.under ? (now - heldSince) / 1000 : 0;
    const airPct = Math.round(s.air * 100);
    set('air', String(airPct));
    set('imag', String(100 - airPct));
    set('held', mmss(held));
    bar('air-bar', s.air);
    bar('imag-bar', s.imagination);
    set('m-rec', s.under ? 'REC' : 'STBY');
    set('m-tc', timecode(held));
    set('m-depth', metres(s.depth));
    set('m-temp', `${Math.round(s.temp)} °C`);
    set('m-air', String(airPct).padStart(3, '0'));
    set('m-imag', String(100 - airPct).padStart(3, '0'));
    bar('m-air-bar', s.air);
    bar('m-imag-bar', s.imagination);

    // the name sinks out of sight as you leave the surface, instead of sliding under the menu
    const gone = Math.max(0, 1 - Math.max(0, scrollY / innerHeight - 0.12) / 0.38).toFixed(2);
    if (body.dataset.gone !== gone) {
      body.dataset.gone = gone;
      body.style.setProperty('--hero', gone);
      document.getElementById('surface').style.visibility = gone === '0.00' ? 'hidden' : '';
    }

    const title = s.under ? `${s.zone} · ${c.name}` : baseTitle;
    if (document.title !== title) document.title = title;
    audio.update({ mode: s.mode, fallSpeed: s.fallSpeed, drown: s.drown, time: now / 1000 });
  }
  requestAnimationFrame(tick);
}
requestAnimationFrame(tick);
mountType({ ocean, progress: sectionProgress, reducedMotion });

console.log('%c≈ You went looking under the surface. Good instinct. ≈', 'color:#7fd3e6;font-style:italic');

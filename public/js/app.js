import qrcode from './vendor/qrcode.mjs';

// Zenad AI front end.
// Every piece of dynamic content is inserted as text, never as HTML, so AI output
// and user input can't inject markup.

const $root = document.getElementById('root');
const $toasts = document.getElementById('toasts');
let me = null;

/* ---------------------------------------------------------------- helpers */
function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === false || v == null) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat(Infinity)) {
    if (kid == null || kid === false) continue;
    el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  }
  return el;
}

const ICONS = {
  grid: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  plus: 'M12 5v14M5 12h14',
  link: 'M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1 1M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1-1',
  logout: 'M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 8l-4 4 4 4M6 12h10',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  x: 'M6 6l12 12M18 6L6 18',
  pause: 'M9 5v14M15 5v14',
  play: 'M7 4.5l12 7.5-12 7.5z',
  lock: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3',
  spark: 'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z',
  target: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7.5a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9zM12 11.5v1',
  chart: 'M4 20V11M10 20V5M16 20v-7M2 20h20',
  arrow: 'M5 12h14M13 6l6 6-6 6',
  back: 'M19 12H5M11 6l-6 6 6 6',
  film: 'M4 5h16v14H4zM8 5v14M16 5v14M4 9h4M4 15h4M16 9h4M16 15h4',
  refresh: 'M20 11a8 8 0 1 0-2.3 5.7M20 5v6h-6',
  wallet: 'M4 7h15a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1zM4 7l11-3v3M16 13h1',
  eye: 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
  cursor: 'M5 3l14 7-6 2-2 6z',
  flag: 'M5 21V4M5 4h11l-2 4 2 4H5',
  info: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 11v5M12 8h.01',
  bolt: 'M13 2L4 14h7l-1 8 9-12h-7z',
  key: 'M14.5 9.5a4.5 4.5 0 1 1-1.3-3.2 4.5 4.5 0 0 1 1.3 3.2zM12.7 12.7L20 20M17 17l2-2M15 15l2-2',
  store: 'M4 9l1.5-5h13L20 9M4 9h16M4 9a2.7 2.7 0 0 0 5.3 0 2.7 2.7 0 0 0 5.4 0 2.7 2.7 0 0 0 5.3 0M5 11v9h14v-9M10 20v-5h4v5',
  copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
  image: 'M4 5h16v14H4zM4 15l5-5 4 4 2-2 5 5M15 9.5a1.5 1.5 0 1 0 0-.01',
  upload: 'M12 16V4M7 9l5-5 5 5M4 20h16',
  menu: 'M4 7h16M4 12h16M4 17h16',
  chat: 'M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12zM8.5 12h.01M12 12h.01M15.5 12h.01',
  users: 'M16 19v-1a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v1M9.5 10a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM21 19v-1a4 4 0 0 0-3-3.9M15.5 3.1a3.5 3.5 0 0 1 0 6.8',
  star: 'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z',
  globe: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c2.5 2.5 3.8 5.5 3.8 9s-1.3 6.5-3.8 9c-2.5-2.5-3.8-5.5-3.8-9s1.3-6.5 3.8-9z',
  shield: 'M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6zM8.5 12l2.5 2.5 4.5-5',
};
const SVGNS = 'http://www.w3.org/2000/svg';
function icon(name, size = 18) {
  const s = document.createElementNS(SVGNS, 'svg');
  for (const [k, v] of Object.entries({ viewBox: '0 0 24 24', width: size, height: size, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.8, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true', class: 'ic' })) s.setAttribute(k, v);
  const p = document.createElementNS(SVGNS, 'path');
  p.setAttribute('d', ICONS[name] || ICONS.info);
  s.append(p);
  return s;
}

function mount(...nodes) { $root.replaceChildren(...nodes); labelTables($root); window.scrollTo(0, 0); }

function toast(msg, kind = 'info') {
  const t = h('div', { class: 'toast ' + kind }, icon(kind === 'err' ? 'info' : kind === 'ok' ? 'check' : 'spark'), msg);
  $toasts.append(t);
  setTimeout(() => t.remove(), 3800);
}

async function api(path, { method = 'GET', body } = {}) {
  let res;
  try {
    res = await fetch('/api' + path, {
      method, credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', 'X-Zenad': '1' },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    // "Failed to fetch": the browser could not reach the server at all.
    const e = new Error('Cannot reach the Zenad AI server. It is not running or it stopped. Start it with "npm run dev" and try again.');
    e.status = 0; throw e;
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status >= 502 && !data.error) { const e = new Error('The Zenad AI server is not responding. Make sure it is running (npm run dev).'); e.status = res.status; throw e; }
    const e = new Error(data.error || 'Something went wrong.');
    e.status = res.status; e.data = data; throw e;
  }
  return data;
}

const money = (n, d = 0) => '$' + Number(n || 0).toLocaleString(undefined, { minimumFractionDigits: d, maximumFractionDigits: 2 });
// Costs keep enough digits to never show a misleading $0.00 (e.g. $0.0042 per visit).
const cost = (v) => (v == null || !(v > 0) ? '—' : v >= 0.01 ? money(v, 2) : '$' + Number(v).toPrecision(2));
const num = (n) => Number(n || 0).toLocaleString();
const initial = (s) => (String(s || '?').trim()[0] || '?').toUpperCase();
const ago = (d) => {
  const s = (Date.now() - new Date(d).getTime()) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return Math.floor(s / 60) + ' min ago';
  if (s < 86400) return Math.floor(s / 3600) + ' h ago';
  return new Date(d).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
};

// Platforms Zenad AI runs ads on (on its own ad accounts; users never connect accounts).
// Platform logos live in public/logos/<platform>.svg (see README.txt there).
const PLATFORMS = {
  facebook: { name: 'Facebook', group: 'Meta', sub: 'Feed, Stories and Reels', mono: 'f' },
  instagram: { name: 'Instagram', group: 'Meta', sub: 'Reels, Stories and Explore', mono: 'IG' },
  tiktok: { name: 'TikTok', sub: 'For You feed', mono: 'TT' },
  youtube: { name: 'YouTube', group: 'Google', sub: 'Shorts and in-stream video', mono: 'YT' },
  google: { name: 'Google', sub: 'Search and Display', mono: 'G' },
  snapchat: { name: 'Snapchat', sub: 'Stories and Spotlight', mono: 'S' },
  meta: { name: 'Meta', sub: 'Facebook and Instagram', mono: 'M', legacy: true },
  pinterest: { name: 'Pinterest', sub: 'Pins', mono: 'P', legacy: true },
};
const ACTIVE_PLATFORMS = Object.keys(PLATFORMS).filter((k) => !PLATFORMS[k].legacy);
const platformList = (ps) => ps.map((x) => (PLATFORMS[x] || { name: x }).name).join(', ');
function platLogo(p, size = 20) {
  const meta = PLATFORMS[p] || { name: p, mono: String(p || '?').slice(0, 2).toUpperCase() };
  const box = h('span', { class: 'plogo plogo-' + p, 'aria-label': meta.name, title: meta.name });
  box.style.width = size + 'px'; box.style.height = size + 'px'; box.style.fontSize = Math.round(size * 0.42) + 'px';
  const mono = () => box.replaceChildren(h('span', { class: 'mono' }, meta.mono || '?'));
  const img = h('img', { src: `/logos/${p}.svg`, alt: '' });
  img.addEventListener('error', () => { if (!img.dataset.tried) { img.dataset.tried = '1'; img.src = `/logos/${p}.png`; } else mono(); });
  img.addEventListener('load', () => box.classList.add('has-logo'));
  box.append(img);
  return box;
}
async function zenadGeoStates(country) {
  if (!country) return [];
  try {
    const r = await fetch('https://countriesnow.space/api/v0.1/countries/states', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ country }) });
    const j = await r.json();
    return (j.data?.states || []).map((s) => s.name || s.state_name).filter(Boolean);
  } catch { return []; }
}

async function zenadGeoCities(country, state) {
  if (!country) return [];
  try {
    const r = await fetch(state ? 'https://countriesnow.space/api/v0.1/countries/state/cities' : 'https://countriesnow.space/api/v0.1/countries/cities', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(state ? { country, state } : { country }) });
    const j = await r.json();
    return Array.isArray(j.data) ? j.data : [];
  } catch { return []; }
}

const GOALS = {
  sales: ['Sales', 'Get people to buy'],
  leads: ['Leads', 'Collect sign-ups or enquiries'],
  installs: ['App installs', 'Grow your app'],
  traffic: ['Traffic', 'Send visitors to your site'],
  awareness: ['Awareness', 'Get your name known'],
};
const STYLES = {
  realistic: ['Realistic video', 'Lifelike scenes and voiceover'],
  demo: ['Product demo', 'Show it working, step by step'],
  ugc: ['Creator style', 'Selfie-style, talking to camera'],
  carousel: ['Image carousel', 'Swipeable images with captions'],
};
const TONES = { friendly: 'Friendly', bold: 'Bold', professional: 'Professional', playful: 'Playful', luxury: 'Luxury' };
const STATUS = { awaiting_credit: 'Waiting for ad credit', completed: 'Completed', admin_review: 'Final review', live: 'Live', review: 'Approve your ads', ready_to_launch: 'Ready to launch', paused: 'Paused', approved: 'Approved', pending: 'Needs review', rejected: 'Rejected', flagged: 'Needs edits', connected: 'Connected', not_connected: 'Not connected' };

const pill = (status) => h('span', { class: 'pill st-' + status }, STATUS[status] || status);
const plat = (p) => h('span', { class: 'plat' }, platLogo(p, 18), PLATFORMS[p] ? PLATFORMS[p].name : p);
// Zenad AI logo. variant: undefined = full logo, true = white logo (dark backgrounds), 'mark' = icon only.
const brandMark = (variant) => h('a', { class: 'brand' + (variant === 'mark' ? ' mark-only' : ''), href: me ? '#/dashboard' : '#/', 'aria-label': 'Zenad AI home' },
  h('img', { src: variant === 'mark' ? '/brand/zenad-mark.svg' : variant === true ? '/brand/zenad-logo-white.svg' : '/brand/zenad-logo.svg', alt: 'Zenad AI' }));

/* ---------------------------------------------------------- phone preview */
function phone({ brand = 'Your brand', hook = '', captions = [], cta = 'Learn more', platform = '', animate = true, cls = '', image = null }) {
  const caps = (captions.length ? captions : ['']).slice(0, 3);
  return h('div', { class: `phone pv-${platform} ${cls}` },
    h('div', { class: 'phone-screen' + (image ? ' has-img' : '') },
      image ? h('img', { class: 'ph-img', src: image, alt: '' }) : null,
      h('div', { class: 'ph-notch' }),
      h('div', { class: 'ph-top' }, h('span', { class: 'av' }, initial(brand)), h('div', {}, h('b', {}, brand), h('small', {}, 'Sponsored'))),
      h('div', { class: 'ph-rail' }, h('i'), h('i'), h('i')),
      h('div', { class: 'ph-hook' }, hook || 'Your scroll-stopping hook appears here'),
      h('div', { class: 'ph-caps' + (animate ? '' : ' static') }, (animate ? caps : caps.slice(0, 1)).filter(Boolean).map((c) => h('span', {}, c))),
      h('div', { class: 'ph-cta' }, cta, icon('arrow', 14)),
      h('div', { class: 'ph-progress' }, h('i'))));
}

/* ============================================================ PUBLIC SITE */
function siteNav() {
  const links = [['#/how', 'How it works'], ['#/features', 'Features'], ['#/pricing', 'Pricing'], ['#/payments', 'Payments'], ['#/about', 'About']];
  const cur = location.hash || '#/';
  const auth = () => (me
    ? [h('a', { class: 'btn btn-accent', href: '#/plans' }, 'Upgrade account', icon('arrow', 16)), h('a', { class: 'btn btn-primary', href: '#/dashboard' }, 'Open dashboard', icon('arrow', 16))]
    : [h('a', { class: 'btn btn-quiet', href: '#/login' }, 'Log in'), h('a', { class: 'btn btn-primary', href: '#/signup' }, 'Start free')]);
  const menu = h('div', { class: 'nav-menu', hidden: true },
    links.map(([href, label]) => h('a', { href, class: cur === href ? 'on' : '' }, label)), h('div', { class: 'nav-menu-auth' }, auth()));
  const toggle = h('button', { class: 'icon-btn nav-toggle', 'aria-label': 'Open menu', 'aria-expanded': 'false' }, icon('menu', 22));
  toggle.addEventListener('click', () => {
    menu.hidden = !menu.hidden;
    toggle.setAttribute('aria-expanded', String(!menu.hidden));
    toggle.replaceChildren(icon(menu.hidden ? 'menu' : 'x', 22));
  });
  const nav = h('header', { class: 'site-nav' }, h('div', { class: 'container' },
    brandMark(),
    h('nav', { class: 'site-links' }, links.map(([href, label]) => h('a', { href, class: cur === href ? 'on' : '' }, label))),
    h('div', { class: 'row nav-auth' }, auth()),
    toggle), menu);
  const onScroll = () => nav.classList.toggle('scrolled', window.scrollY > 8);
  window.addEventListener('scroll', onScroll, { passive: true });
  return nav;
}

function landing() {
  const startHref = me ? '#/new' : '#/signup';
  const step = (n, ic, title, text) => h('div', { class: 'card step-card' }, h('div', { class: 'num' }, n), h('div', { class: 'icn' }, icon(ic, 22)), h('h3', {}, title), h('p', {}, text));
  const priceCard = (name, amt, desc, feats, featured) => h('div', { class: 'card price' + (featured ? ' featured' : '') },
    h('div', { class: 'row between' }, h('h3', {}, name), featured ? h('span', { class: 'pill plain st-approved tag-top' }, 'Most popular') : null),
    h('div', { class: 'amt' }, '$' + amt, h('small', {}, amt ? ' / month' : ' forever')),
    h('p', { class: 'muted' }, desc),
    h('ul', {}, feats.map((f) => h('li', {}, icon('check', 16), f))),
    h('a', { class: 'btn btn-lg btn-block ' + (featured ? 'btn-accent' : 'btn-ghost'), href: amt ? (me ? '#/plans' : '#/signup') : startHref }, amt ? (me ? 'Choose plan' : 'Start with ' + name) : 'Start free'));
  const faq = (q, a) => h('details', {}, h('summary', {}, q, icon('plus', 18)), h('p', {}, a));

  mount(
    siteNav(),
    h('section', { class: 'hero' }, h('div', { class: 'container hero-grid' },
      h('div', {},
        h('span', { class: 'badge-new' }, h('span', {}, 'New'), 'AI that writes, launches and optimizes your ads'),
        h('h1', {}, 'Video ads that ', h('span', { class: 'grad-text' }, 'run themselves.')),
        h('p', { class: 'lede' }, 'Tell Zenad AI what you sell and what you want. It writes hooks that stop the scroll, creates the video ads, finds the right audience and keeps improving them on Facebook, Instagram, TikTok, YouTube, Google and Snapchat. We run the ads for you.'),
        h('div', { class: 'row' },
          h('a', { class: 'btn btn-accent btn-lg', href: startHref }, 'Create my first campaign', icon('arrow', 18)),
          h('button', { class: 'btn btn-ghost btn-lg', onclick: () => document.getElementById('how').scrollIntoView({ behavior: 'smooth' }) }, icon('play', 16), 'See how it works')),
        h('div', { class: 'hero-proof' },
          h('div', {}, icon('check', 16), 'Ready in about 2 minutes'),
          h('div', {}, icon('check', 16), 'You approve every ad'),
          h('div', {}, icon('check', 16), 'Pause any time'))),
      h('div', { class: 'hero-stage', 'aria-hidden': 'true' },
        phone({ brand: 'Lumi Skin', platform: 'tiktok', cls: 'a', hook: 'I stopped buying 6 products. This one replaced them all.', captions: ['One step. Morning and night.', 'Made for busy mornings', 'Tap to see the routine'], cta: 'Shop now' }),
        phone({ brand: 'Fieldbrew', platform: 'instagram', cls: 'b', hook: 'Your 3pm crash has a fix, and it is not more coffee.', captions: ['Clean energy, no jitters', 'Try the starter pack'], cta: 'Try it' }),
        h('div', { class: 'float-card one' }, h('span', { class: 'dot' }, icon('chart', 18)), h('div', {}, h('b', {}, 'Budget moved to best ad'), h('small', {}, 'Optimizer, a moment ago'))),
        h('div', { class: 'float-card two' }, h('span', { class: 'dot' }, icon('spark', 18)), h('div', {}, h('b', {}, '6 hooks running'), h('small', {}, 'Winner promoted automatically')))))),

    h('section', { class: 'platform-strip' }, h('div', { class: 'container' },
      h('span', {}, 'We run your ads on'), ACTIVE_PLATFORMS.map(plat))),

    h('section', { class: 'section', id: 'how' }, h('div', { class: 'container' },
      h('div', { class: 'section-head center' }, h('div', { class: 'eyebrow' }, 'How it works'), h('h2', {}, 'From idea to live ads in four steps'), h('p', {}, 'No editing software, no media buyer, no guesswork. You set the direction, Zenad AI does the work.')),
      h('div', { class: 'steps-grid' },
        step('01', 'spark', 'Tell us about you', 'Your business, what you sell, who it is for, and any rules the ads must follow.'),
        step('02', 'target', 'Pick the goal', 'Sales, leads, installs, traffic or awareness. Set a daily budget and the platforms.'),
        step('03', 'film', 'Approve your ads', 'The AI writes the hooks, scripts, captions and storyboards. Keep what you like.'),
        step('04', 'chart', 'Launch and grow', 'We run your ads for you, no ad accounts needed. Weak ads are paused and budget moves to winners.')))),

    h('section', { class: 'section', id: 'features' }, h('div', { class: 'container' },
      h('div', { class: 'section-head' }, h('div', { class: 'eyebrow' }, 'Features'), h('h2', {}, 'Everything a great ad team does, in one place'), h('p', {}, 'Creative, targeting and optimization work together, so every campaign learns from the last.')),
      h('div', { class: 'bento' },
        h('div', { class: 'card b-wide' },
          h('h3', {}, 'Hooks that stop the scroll'),
          h('p', {}, 'Every ad opens with a hook written for its platform. Several versions run side by side and the winner gets the budget.'),
          h('div', { class: 'hooks-demo', 'aria-hidden': 'true' },
            h('div', { class: 'hook-row win' }, h('b', {}, '"Still doing it the hard way?"'), h('div', { class: 'bar' }, h('i', { class: 'w90' })), h('small', {}, 'winner')),
            h('div', { class: 'hook-row' }, h('span', {}, '"Here is why people are switching"'), h('div', { class: 'bar' }, h('i', { class: 'w62' })), h('small', {}, 'running')),
            h('div', { class: 'hook-row' }, h('span', {}, '"Watch this before you buy"'), h('div', { class: 'bar' }, h('i', { class: 'w41' })), h('small', {}, 'running')),
            h('div', { class: 'hook-row' }, h('span', {}, '"The 10-second fix"'), h('div', { class: 'bar' }, h('i', { class: 'w28' })), h('small', {}, 'paused')))),
        h('div', { class: 'card b-narrow' },
          h('h3', {}, 'Smart audiences'),
          h('p', {}, 'The AI picks who to reach and narrows in on the people who respond.'),
          h('div', { class: 'aud-rings', 'aria-hidden': 'true' }, h('span'), h('span'), h('span'))),
        h('div', { class: 'card b-half b-dark' },
          h('h3', {}, 'Private by design'),
          h('p', {}, 'You get finished ads and clear results. Our AI\'s inner workings stay on our servers.'),
          h('div', { class: 'lock-list' },
            h('div', {}, icon('lock', 16), 'AI runs on secure servers only'),
            h('div', {}, icon('lock', 16), 'Your own deposit address, linked to your account'),
            h('div', {}, icon('lock', 16), 'Your data is never sold'))),
        h('div', { class: 'card b-half' },
          h('h3', {}, 'Always optimizing'),
          h('p', {}, 'A loop runs in the background, every hour, for every live campaign.'),
          h('div', { class: 'loop' },
            h('span', {}, icon('film', 15), 'Create'), h('span', {}, icon('target', 15), 'Target'),
            h('span', {}, icon('play', 15), 'Launch'), h('span', {}, icon('chart', 15), 'Measure'), h('span', {}, icon('refresh', 15), 'Improve')))))),

    h('section', { class: 'section privacy-band' }, h('div', { class: 'container pb-grid' },
      h('div', {},
        h('div', { class: 'eyebrow' }, 'Private by default'),
        h('h2', {}, 'Pay with crypto. Keep your data.'),
        h('p', {}, 'No card numbers, no bank details, no payment companies. Every account gets its own deposit address, and we never sell or share your personal data.'),
        h('div', { class: 'row' }, h('a', { class: 'btn btn-primary', href: '#/payments' }, 'How payments work', icon('arrow', 16)), h('a', { class: 'btn btn-ghost', href: '#/privacy' }, 'Privacy policy'))),
      h('div', { class: 'pb-coins' }, [['usdt', 'USDT'], ['usdc', 'USDC'], ['btc', 'Bitcoin'], ['eth', 'Ethereum']].map(([l, n]) => h('div', { class: 'pb-coin' }, coinLogo(l, 40, n), h('b', {}, n)))))),

    h('section', { class: 'section', id: 'pricing' }, h('div', { class: 'container' },
      h('div', { class: 'section-head center' }, h('div', { class: 'eyebrow' }, 'Pricing'), h('h2', {}, 'Simple yearly plans'), h('p', {}, 'Start free. Upgrade when you need more campaigns and every platform. Plans are billed yearly with crypto; ad credit for the ads themselves is separate.')),
      h('div', { class: 'pricing four' },
        priceCard('Free', 0, 'Try Zenad AI with the Lite engine.', ['Zenad Lite AI engine', 'AI works on your ads once a day', '3 running campaigns', 'Up to 2 platforms per campaign'], false),
        priceCard('Starter', 25, 'The normal engine, on every platform.', ['Zenad Standard AI engine', 'AI works on your ads 2× a day', '25 running campaigns', 'All 6 platforms', '$300 billed yearly'], false),
        priceCard('Growth', 45, 'Smarter targeting, more customers for less credit.', ['Zenad Advanced AI engine', 'AI works on your ads 4× a day', '3 ad versions per platform', '100 running campaigns', '$540 billed yearly'], true),
        priceCard('Scale', 75, 'Our most intelligent, fastest engine.', ['Zenad Max AI engine', 'AI works on your ads 8× a day', '4 ad versions per platform', 'Unlimited campaigns, top priority', '$900 billed yearly'], false)))),

    h('section', { class: 'section', id: 'faq' }, h('div', { class: 'container' },
      h('div', { class: 'section-head center' }, h('div', { class: 'eyebrow' }, 'FAQ'), h('h2', {}, 'Questions, answered')),
      h('div', { class: 'faq' },
        faq('Do I need ad experience?', 'No. You answer a few questions about your business and goal. Zenad AI handles the hooks, scripts, targeting and optimization.'),
        faq('Will ads run without my approval?', 'Never. You preview every ad and approve all of them or one by one. Then Zenad AI does a final check and emails you when they are running. You can pause a campaign at any time.'),
        faq('Which platforms are supported?', 'Facebook and Instagram, TikTok, YouTube, Google Search and Display, and Snapchat.'),
        faq('Do I need my own ad accounts?', 'No. Zenad AI runs your ads for you. You choose the platforms, approve the ads, and watch the results in your analytics.'),
        faq('What do the plans cost?', 'Free to start with the Lite engine. Starter (Standard engine) is $300 a year ($25 a month), Growth (Advanced engine) is $540 a year ($45 a month) and Scale (Max engine, our most intelligent) is $900 a year ($75 a month), all paid with crypto. Ad credit for the ads themselves is separate.'),
        faq('How do I pay?', 'With crypto only: USDT, USDC, BTC or ETH. You buy ad credit and your ads are paid from it. We never ask for card or bank details, and no payment company sees your data.'),
        faq('How does the ad budget work?', 'You set a daily budget for each campaign. Zenad AI spends it on the platforms you pick and shows you every dollar in your analytics. Pause any time.'),
        faq('Is my business data safe?', 'Yes. We never sell or share your personal data, payments are crypto only so we never see card or bank details, API keys are stored encrypted, and the AI runs on our own servers.')))),

    h('section', { class: 'section' }, h('div', { class: 'container' },
      h('div', { class: 'cta-band' },
        h('h2', {}, 'Your next best ad is two minutes away.'),
        h('p', {}, 'Create a campaign, approve the ads you like, and let Zenad AI do the rest.'),
        h('a', { class: 'btn btn-accent btn-lg', href: startHref }, 'Get started free', icon('arrow', 18))))),

    siteFooter());
}

/* =================================================================== AUTH */
function authPage(mode) {
  const signup = mode === 'signup';
  const err = h('div', { class: 'error', role: 'alert' });
  const submit = h('button', { class: 'btn btn-primary btn-lg btn-block', type: 'submit' }, signup ? 'Create account' : 'Log in', icon('arrow', 18));
  const form = h('form', { class: 'auth-form', onsubmit: async (e) => {
    e.preventDefault(); err.replaceChildren();
    const d = Object.fromEntries(new FormData(e.target));
    submit.disabled = true;
    try {
      ({ user: me } = await api('/auth/' + mode, { method: 'POST', body: d }));
      location.hash = me.isAdmin ? '#/admin' : signup ? '#/setup' : '#/dashboard';
    } catch (x) { err.append(icon('info', 16), x.message); submit.disabled = false; }
  } },
    h('h1', {}, signup ? 'Create your account' : 'Welcome back'),
    h('p', { class: 'sub' }, signup ? 'Start your first AI campaign in about two minutes.' : 'Log in to see your campaigns and results.'),
    err,
    signup && h('div', { class: 'field' }, h('label', { for: 'name' }, 'Your name'), h('input', { class: 'input', id: 'name', name: 'name', autocomplete: 'name', placeholder: 'John Smith' })),
    h('div', { class: 'field' }, h('label', { for: 'email' }, 'Email'), h('input', { class: 'input', id: 'email', name: 'email', type: 'email', required: true, autocomplete: 'email', placeholder: 'you@business.com' })),
    h('div', { class: 'field' }, h('label', { for: 'password' }, 'Password'), h('input', { class: 'input', id: 'password', name: 'password', type: 'password', minlength: 8, required: true, autocomplete: signup ? 'new-password' : 'current-password', placeholder: 'At least 8 characters' })),
    submit,
    h('p', { class: 'alt' }, signup ? 'Already have an account? ' : 'New to Zenad AI? ', h('a', { href: signup ? '#/login' : '#/signup' }, signup ? 'Log in' : 'Create an account')));

  mount(h('div', { class: 'auth' },
    h('aside', { class: 'auth-side' },
      brandMark(true),
      h('div', {},
        h('h2', {}, 'Ads that write, launch and improve themselves.'),
        h('p', {}, 'Hooks, video scripts, targeting and optimization across Facebook, Instagram, TikTok, YouTube, Google and Snapchat.'),
        phone({ brand: 'Your brand', platform: 'instagram', hook: 'This is where your best-performing ad starts.', captions: ['Written by Zenad AI', 'Approved by you'], cta: 'Shop now' })),
      h('small', { class: 'muted' }, 'You approve every ad before it runs.')),
    h('main', { class: 'auth-main' }, h('a', { class: 'btn btn-quiet auth-back', href: '#/' }, icon('back', 16), 'Home'), form)));
  document.getElementById('email')?.focus();
}

/* ============================================================== APP SHELL */
// Ad spend comes out of ad credit through the day: keep the balance on screen up to date.
let balanceTimer = null;
function startBalanceTicker() {
  if (balanceTimer) return;
  balanceTimer = setInterval(async () => {
    if (!me || document.hidden) return;
    try {
      const r = await api('/auth/me');
      if (r && r.user) { me.creditCents = r.user.creditCents; document.querySelectorAll('.bal-sm').forEach((el) => { el.textContent = usd(me.creditCents); }); }
    } catch { /* offline: try again next time */ }
  }, 30000);
}

function shell(active, ...content) {
  startBalanceTicker();
  const link = (href, ic, label, key) => h('a', { href, class: active === key ? 'on' : '' }, icon(ic, 18), label, key === 'support' && me.supportUnread ? h('span', { class: 'nbadge' }, me.supportUnread) : null);
  const logout = async () => { await api('/auth/logout', { method: 'POST' }).catch(() => {}); me = null; location.hash = '#/'; };
  const name = me.name || me.email.split('@')[0];
  return h('div', { class: 'shell' },
    h('aside', { class: 'sidebar' },
      brandMark(),
      h('div', {}, h('div', { class: 'side-label' }, 'Workspace'), h('nav', { class: 'side-nav' },
        link('#/dashboard', 'grid', 'Campaigns', 'dashboard'),
        link('#/new', 'plus', 'New campaign', 'new'),
        link('#/keys', 'key', 'API keys', 'keys'),
        link('#/analytics', 'chart', 'Analytics', 'analytics'),
        link('#/billing', 'wallet', 'Ad credit', 'billing'),
        link('#/plans', 'star', 'Plans', 'plans'),
        link('#/support', 'chat', 'Support', 'support'),
        me.isAdmin ? link('#/admin', 'check', 'Admin panel', 'admin') : null)),
      h('div', { class: 'side-foot' },
        h('div', { class: 'plan-card' }, h('a', { class: 'plan-line', href: '#/plans' }, h('span', {}, icon('star', 13), (me.planName || 'Free') + ' · ' + ((me.engineName || 'Zenad Lite').replace('Zenad ', ''))), me.plan === 'free' || !me.plan ? h('b', {}, 'Upgrade') : null), h('small', { class: 'muted' }, 'Ad credit'), h('b', { class: 'bal-sm' }, usd(me.creditCents)), h('a', { class: 'btn btn-primary btn-sm btn-block', href: '#/billing' }, icon('plus', 14), 'Buy credit')),
        h('div', { class: 'me' }, h('span', { class: 'av' }, initial(name)), h('div', { class: 'who' }, h('b', {}, name), h('small', {}, me.email)),
          h('button', { class: 'icon-btn', title: 'Log out', 'aria-label': 'Log out', onclick: logout }, icon('logout', 18))))),
    h('div', { class: 'main' },
      h('div', { class: 'mobile-bar' }, brandMark('mark'),
        h('div', { class: 'row mb-actions' },
          h('a', { class: 'credit-chip', href: '#/billing' }, icon('wallet', 14), usd(me.creditCents)),
          h('a', { class: 'icon-btn has-badge', href: '#/support', 'aria-label': 'Support' }, icon('chat', 18), me.supportUnread ? h('span', { class: 'dot' }) : null),
          me.isAdmin ? h('a', { class: 'icon-btn', href: '#/admin', 'aria-label': 'Admin panel' }, icon('check', 18)) : null,
          h('button', { class: 'icon-btn', 'aria-label': 'Log out', onclick: logout }, icon('logout', 18)))),
      h('div', { class: 'page' }, content),
      h('nav', { class: 'tabbar', 'aria-label': 'Main' },
        [['#/dashboard', 'grid', 'Campaigns', 'dashboard'], ['#/new', 'plus', 'New', 'new'], ['#/analytics', 'chart', 'Analytics', 'analytics'], ['#/billing', 'wallet', 'Credit', 'billing'], ['#/keys', 'key', 'API keys', 'keys']]
          .map(([href, ic, label, key]) => h('a', { href, class: active === key ? 'on' : '' }, icon(ic, 20), h('span', {}, label))))));
}
const loadingPage = (active) => mount(shell(active, h('div', { class: 'loading' }, h('div', { class: 'spinner' }))));

/* ============================================================== DASHBOARD */
async function dashboard() {
  loadingPage('dashboard');
  const [{ campaigns }, overview] = await Promise.all([api('/campaigns'), api('/analytics?days=14').catch(() => null)]);
  const first = (me.name || '').split(' ')[0];
  const head = h('div', { class: 'page-head' },
    h('div', {}, h('h1', {}, first ? `Welcome back, ${first}` : 'Your campaigns'), h('p', {}, 'Create, review and track every campaign in one place.')),
    h('a', { class: 'btn btn-accent', href: '#/new' }, icon('plus', 18), 'New campaign'));

  if (!campaigns.length) {
    return mount(shell('dashboard', head, h('div', { class: 'card empty' },
      h('div', { class: 'art' }, icon('spark', 40)),
      h('h2', {}, 'Create your first campaign'),
      h('p', {}, 'Answer a few questions and Zenad AI will write your first set of ads in under a minute. Nothing runs until you approve it.'),
      h('a', { class: 'btn btn-accent btn-lg', href: '#/new' }, 'Start a campaign', icon('arrow', 18)))));
  }

  const count = (s) => campaigns.filter((c) => c.status === s).length;
  const stat = (ic, k, v, s) => h('div', { class: 'card stat' }, h('div', { class: 'k' }, icon(ic, 16), k), h('div', { class: 'v' }, v), h('div', { class: 's' }, s));
  const totalBudget = campaigns.filter((c) => c.status === 'live').reduce((a, c) => a + c.dailyBudget, 0);

  const hasResults = !!overview;
  const overviewCard = hasResults ? h('div', { class: 'card card-pad chart-card' },
    h('div', { class: 'section-bar' }, h('div', {}, h('h3', {}, 'Last 14 days'), h('p', { class: 'muted small' },
      `${money(overview.totals.spend, 2)} spent · ${compact(overview.totals.impressions)} views · ${compact(overview.totals.clicks)} visits · ${num(overview.totals.results)} sales`)),
    h('a', { class: 'btn btn-ghost btn-sm', href: '#/analytics' }, 'Full analytics', icon('arrow', 15))),
    lineChart(overview.series, 'results')) : null;
  mount(shell('dashboard', head,
    overviewCard,
    h('div', { class: 'stats' },
      stat('grid', 'Campaigns', campaigns.length, 'All time'),
      stat('play', 'Live', count('live'), 'Running now'),
      stat('eye', 'To approve', count('review'), count('admin_review') ? `${count('admin_review')} in final review` : 'Ads waiting for you'),
      stat('wallet', 'Live daily budget', money(totalBudget), 'Across live campaigns')),
    h('div', { class: 'card table-card' },
      h('div', { class: 'table-head' }, h('h3', {}, 'All campaigns'), h('span', { class: 'muted' }, campaigns.length + ' total')),
      h('table', { class: 'list' },
        h('thead', {}, h('tr', {}, h('th', {}, 'Campaign'), h('th', { class: 'hide-sm' }, 'Platforms'), h('th', { class: 'hide-sm' }, 'Budget'), h('th', {}, 'Status'))),
        h('tbody', {}, campaigns.map((c) => h('tr', { onclick: () => { location.hash = '#/campaign/' + c.id; }, tabindex: 0, onkeydown: (e) => { if (e.key === 'Enter') location.hash = '#/campaign/' + c.id; } },
          h('td', {}, h('div', { class: 'cell-brand' }, h('span', { class: 'logo' }, initial(c.brandName)), h('div', {}, h('b', {}, c.brandName), h('small', {}, (c.partnerName ? 'From ' + c.partnerName + ' · ' : '') + (GOALS[c.goal] || [c.goal])[0] + ' · created ' + ago(c.createdAt))))),
          h('td', { class: 'hide-sm' }, h('div', { class: 'plat-list' }, c.platforms.map(plat))),
          h('td', { class: 'hide-sm' }, money(c.dailyBudget), h('span', { class: 'muted' }, ' / day')),
          h('td', {}, pill(c.status)))))))));
}

/* ================================================================= WIZARD */
// Small illustrations for the option cards (pure CSS, no external images).
const goalArt = (g) => h('span', { class: 'art-goal ag-' + g }, icon({ sales: 'wallet', leads: 'users', installs: 'upload', traffic: 'cursor', awareness: 'eye' }[g], 20));
const styleArt = (st) => h('span', { class: 'mini mini-' + st, 'aria-hidden': 'true' },
  st === 'realistic' ? [h('i', { class: 'sun' }), h('i', { class: 'hill' }), h('i', { class: 'hill b' })]
    : st === 'demo' ? [h('i', { class: 'scr' }), h('i', { class: 'tap' })]
      : st === 'ugc' ? [h('i', { class: 'head' }), h('i', { class: 'body' }), h('i', { class: 'rec' })]
        : [h('i', { class: 'card c1' }), h('i', { class: 'card c2' }), h('i', { class: 'card c3' })]);

const WIZ_STEPS = [
  ['Your business', 'What you sell'],
  ['Goal and budget', 'What success means'],
  ['Images', 'Photos and logo'],
  ['Look and feel', 'Style and tone'],
  ['Review', 'Check and create'],
];
const wiz = { step: 0, d: {} };
function resetWiz() { wiz.step = 0; wiz.d = { name: '', website: '', description: '', country: '', goal: 'sales', platforms: ['facebook', 'instagram'], dailyBudget: 20, durationDays: 14, style: 'realistic', tone: 'friendly', rulesText: '', assets: [] }; }
resetWiz();

function newCampaign() {
  const d = wiz.d;
  const err = h('div', { class: 'error', role: 'alert' });
  const fail = (m) => { err.replaceChildren(icon('info', 16), m); err.scrollIntoView({ block: 'center', behavior: 'smooth' }); };
  const go = (n) => { wiz.step = n; newCampaign(); };

  // live preview pieces
  const pvBox = h('div', {});
  const sumBox = h('div', { class: 'card summary' });
  const refreshSide = () => {
    const p = d.platforms[0] || 'instagram';
    const hero = d.assets.find((a) => a.kind !== 'logo') || d.assets[0];
    pvBox.replaceChildren(phone({ image: hero ? hero.url : null, brand: d.name || 'Your brand', platform: p, hook: d.name ? `Here is why people love ${d.name}.` : '', captions: [d.description ? d.description.slice(0, 40) : 'Captions appear here', GOALS[d.goal][1]], cta: { sales: 'Shop now', leads: 'Get a quote', installs: 'Install', traffic: 'Learn more', awareness: 'Discover' }[d.goal] }));
    const row = (k, v) => h('div', {}, h('span', {}, k), h('b', {}, v));
    sumBox.replaceChildren(
      row('Business', d.name || '—'), row('Goal', GOALS[d.goal][0]),
      row('Platforms', platformList(d.platforms) || '—'),
      row('Daily budget', money(d.dailyBudget)), row('Images', d.assets.length ? String(d.assets.length) : 'None yet'), row('Style', STYLES[d.style][0]), row('Tone', TONES[d.tone]));
  };

  const input = (key, attrs = {}, tag = 'input') => {
    const el = h(tag, { class: 'input', id: 'f-' + key, ...attrs });
    el.value = d[key] ?? '';
    el.addEventListener('input', () => { d[key] = el.value; refreshSide(); });
    return el;
  };
  const field = (key, label, el, hint) => h('div', { class: 'field' }, h('label', { for: 'f-' + key }, label), el, hint ? h('span', { class: 'hint' }, hint) : null);
  const choiceGrid = (opts, isOn, onPick, art) => {
    const box = h('div', { class: 'choices' + (art ? ' with-art' : '') });
    const paint = () => box.replaceChildren(...Object.entries(opts).map(([val, [title, sub]]) => h('button', {
      type: 'button', class: 'choice' + (isOn(val) ? ' on' : ''), 'aria-pressed': String(isOn(val)),
      onclick: () => { onPick(val); paint(); refreshSide(); },
    }, h('span', { class: 'check' }, icon('check', 12)), art ? art(val) : null, h('b', {}, title), h('small', {}, sub))));
    paint(); return box;
  };
  const chipRow = (opts, isOn, onPick) => {
    const box = h('div', { class: 'chips' });
    const paint = () => box.replaceChildren(...Object.entries(opts).map(([val, label]) => h('button', {
      type: 'button', class: 'chip' + (isOn(val) ? ' on' : ''), onclick: () => { onPick(val); paint(); refreshSide(); },
    }, label)));
    paint(); return box;
  };

  let title, sub, body, next;
  if (wiz.step === 0) {
    title = 'Tell us about your business'; sub = 'The AI uses this to understand your offer and your customers.';
    body = [
      field('name', 'Business name', input('name', { maxlength: 120, placeholder: 'e.g. Lumi Skin', autocomplete: 'organization' })),
      field('description', 'What do you sell, and who is it for?', input('description', { maxlength: 2000, placeholder: 'e.g. Natural skincare for busy women in the United States who want a simple routine.' }, 'textarea'), 'The more specific, the better the hooks.'),
      h('div', { class: 'review-grid' },
        field('website', 'Website (optional)', input('website', { maxlength: 300, placeholder: 'https://' })),
        field('country', 'Main country', input('country', { maxlength: 80, placeholder: 'e.g. United States' })))
    ];
    next = () => (d.name.trim() ? go(1) : fail('Please enter your business name.'));
  } else if (wiz.step === 1) {
    title = 'What should the ads achieve?'; sub = 'Pick one goal, where to run, and how much to spend per day.';
    const budget = h('input', { class: 'input', id: 'f-budget', type: 'number', min: 1, max: 100000 });
    budget.value = d.dailyBudget;
    budget.addEventListener('input', () => { d.dailyBudget = Number(budget.value); refreshSide(); });
    body = [
      h('div', { class: 'wz-section' }, h('span', { class: 'label' }, 'Goal'), choiceGrid(GOALS, (v) => d.goal === v, (v) => { d.goal = v; }, goalArt)),
      h('div', { class: 'wz-section' }, h('span', { class: 'label' }, 'Platforms'),
        choiceGrid(Object.fromEntries(ACTIVE_PLATFORMS.map((k) => [k, [PLATFORMS[k].name, PLATFORMS[k].sub]])), (v) => d.platforms.includes(v),
          (v) => {
            const max = (me.limits && me.limits.platformsPerCampaign) || 6;
            if (!d.platforms.includes(v) && d.platforms.length >= max) { toast(`Your ${me.planName || 'Free'} plan allows ${max} platforms per campaign. Upgrade on the Plans page for all 6.`, 'err'); return; }
            d.platforms = d.platforms.includes(v) ? d.platforms.filter((x) => x !== v) : [...d.platforms, v];
          }, (v) => h('span', { class: 'choice-logo' }, platLogo(v, 34))),
        h('span', { class: 'hint' }, 'Pick one or more. Zenad AI runs the ads for you, no ad accounts needed.')),
      h('div', { class: 'wz-section' }, h('label', { class: 'label', for: 'f-budget' }, 'Daily budget (USD)'),
        h('div', { class: 'row' },
          h('div', { class: 'input-prefix' }, h('span', {}, '$'), budget),
          h('div', { class: 'chips' }, [10, 20, 50, 100].map((v) => h('button', { type: 'button', class: 'chip' + (d.dailyBudget === v ? ' on' : ''), onclick: () => { d.dailyBudget = v; newCampaign(); } }, '$' + v)))),
        h('span', { class: 'hint' }, 'Split across the platforms you picked. You can change it or pause any time.')),
      h('div', { class: 'wz-section' }, h('label', { class: 'label' }, 'How long should the ads run?'),
        h('div', { class: 'chips' }, [[7, '7 days'], [14, '14 days'], [30, '30 days'], [60, '60 days'], [null, 'Until I pause']].map(([v, t]) =>
          h('button', { type: 'button', class: 'chip' + (d.durationDays === v ? ' on' : ''), onclick: () => { d.durationDays = v; newCampaign(); } }, t))),
        h('span', { class: 'hint' }, d.durationDays ? `About ${money(d.dailyBudget * d.durationDays)} in total over ${d.durationDays} days. Spend comes from your ad credit.` : 'Runs every day until you pause it. Spend comes from your ad credit.')),
    ];
    next = () => {
      if (!d.platforms.length) return fail('Pick at least one platform.');
      if (!(d.dailyBudget >= 1)) return fail('Enter a daily budget of at least $1.');
      go(2);
    };
  } else if (wiz.step === 2) {
    title = 'Add your images'; sub = 'Upload product photos, your logo and lifestyle shots. Each ad is built around one of them.';
    body = [
      imagePicker(d, refreshSide),
      h('div', { class: 'tips' },
        h('div', {}, icon('image', 16), h('span', {}, h('b', {}, 'Product: '), 'clear photos of what you sell')),
        h('div', {}, icon('users', 16), h('span', {}, h('b', {}, 'Lifestyle: '), 'your product being used by real people')),
        h('div', {}, icon('spark', 16), h('span', {}, h('b', {}, 'Logo: '), 'shown at the end of your ads'))),
    ];
    next = () => go(3);
  } else if (wiz.step === 3) {
    title = 'How should the ads look and sound?'; sub = 'Choose a style and tone. Add any rules the AI must follow.';
    body = [
      h('div', { class: 'wz-section' }, h('span', { class: 'label' }, 'Ad style'), choiceGrid(STYLES, (v) => d.style === v, (v) => { d.style = v; }, styleArt)),
      h('div', { class: 'wz-section' }, h('span', { class: 'label' }, 'Tone of voice'), chipRow(TONES, (v) => d.tone === v, (v) => { d.tone = v; })),
      me.limits && me.limits.brandRules === false
        ? h('div', { class: 'note' }, icon('lock', 16), h('span', {}, h('b', {}, 'Brand rules '), 'let you tell Zenad AI what it must always or never say. Available on paid plans. ', h('a', { class: 'link-btn', href: '#/plans' }, 'See plans')))
        : field('rulesText', 'Rules for the AI (optional)', input('rulesText', { placeholder: 'One per line, e.g.\nNever mention competitors\nAlways say "free delivery in the United States"' }, 'textarea'), 'Up to 10 rules.')
    ];
    next = () => go(4);
  } else {
    title = 'Review and create'; sub = 'Check the details. The AI will write your ads, and nothing runs until you approve.';
    const item = (k, v) => h('div', { class: 'review-item' }, h('small', {}, k), h('b', {}, v));
    const rules = String(d.rulesText || '').split('\n').map((s) => s.trim()).filter(Boolean);
    body = [
      h('div', { class: 'review-grid' },
        item('Business', d.name), item('Country', d.country || 'Not set'),
        item('Goal', GOALS[d.goal][0]), item('Daily budget', money(d.dailyBudget)), item('Runs for', d.durationDays ? `${d.durationDays} days` : 'Until you pause it'),
        item('Platforms', platformList(d.platforms)), item('Ads to create', d.platforms.length * 2 + ' (2 per platform)'),
        item('Style', STYLES[d.style][0]), item('Tone', TONES[d.tone])),
      h('div', { class: 'wz-section' }),
      d.assets.length ? h('div', { class: 'review-item' }, h('small', {}, `Your images (${d.assets.length})`),
        h('div', { class: 'review-thumbs' }, d.assets.map((a) => h('img', { src: a.url, alt: a.name || 'Image', title: ASSET_KINDS[a.kind] })))) : null,
      d.assets.length ? h('div', { class: 'wz-section' }) : null,
      d.description ? h('div', { class: 'review-item' }, h('small', {}, 'About the business'), h('b', {}, d.description)) : null,
      rules.length ? h('div', { class: 'review-item' }, h('small', {}, 'Rules'), h('b', {}, rules.join(' · '))) : null,
      h('div', { class: 'wz-section' }),
      h('div', { class: 'note' }, icon('wallet', 16), h('span', {}, `Creating ads is free. To launch, you need at least ${money(d.dailyBudget)} of ad credit (one day of budget). Your balance: ${usd(me.creditCents)}.`)),
    ];
    next = submit;
  }

  async function submit() {
    const stepsUi = ['Understanding your brand', 'Writing scroll-stopping hooks', 'Scripting and storyboarding', 'Choosing your audience', 'Checking ad platform rules'];
    const items = stepsUi.map((t) => h('div', { class: 'gen-item' }, h('span', { class: 's' }), t));
    let i = 0;
    const paint = () => items.forEach((el, j) => { el.className = 'gen-item' + (j < i ? ' done' : j === i ? ' active' : ''); el.firstChild.replaceChildren(j < i ? icon('check', 12) : ''); });
    paint();
    mount(shell('new', h('div', { class: 'card gen' }, h('div', { class: 'orb' }, icon('spark', 34)), h('h2', {}, 'Creating your ads'), h('p', { class: 'muted' }, 'This usually takes under a minute. Please keep this page open.'), h('div', { class: 'gen-list' }, items))));
    const timer = setInterval(() => { if (i < items.length - 1) { i++; paint(); } }, 1800);
    try {
      const rules = String(d.rulesText || '').split('\n').map((s) => s.trim()).filter(Boolean).slice(0, 10);
      const { campaign } = await api('/campaigns', { method: 'POST', body: {
        brand: { name: d.name.trim(), website: d.website || undefined, description: d.description || undefined, country: d.country || undefined, tone: d.tone, rules },
        goal: d.goal, dailyBudget: Number(d.dailyBudget), durationDays: d.durationDays ? Number(d.durationDays) : null, platforms: d.platforms, style: d.style, languages: ['English'], assetIds: d.assets.map((a) => a.id),
      } });
      clearInterval(timer); i = items.length; paint();
      resetWiz();
      setTimeout(() => { location.hash = '#/campaign/' + campaign.id; toast('Your ads are ready for review.', 'ok'); }, 400);
    } catch (x) {
      clearInterval(timer); wiz.step = 4; newCampaign(); toast(x.message, 'err');
    }
  }

  const stepsNav = h('div', { class: 'card wz-steps' }, WIZ_STEPS.map(([t, s], j) => h('div', { class: 'wz-step' + (j === wiz.step ? ' on' : j < wiz.step ? ' done' : '') },
    h('span', { class: 'n' }, j < wiz.step ? icon('check', 14) : String(j + 1)), h('div', {}, h('b', {}, t), h('small', {}, s)))));

  refreshSide();
  mount(shell('new',
    h('div', { class: 'page-head' }, h('div', {}, h('h1', {}, 'New campaign'), h('p', {}, 'Five quick steps. About two minutes.'))),
    h('div', { class: 'wizard' },
      stepsNav,
      h('div', { class: 'card wz-body' },
        h('h2', {}, title), h('p', { class: 'muted' }, sub), err, body,
        h('div', { class: 'wz-foot' },
          wiz.step > 0 ? h('button', { class: 'btn btn-ghost', type: 'button', onclick: () => go(wiz.step - 1) }, icon('back', 16), 'Back') : h('span'),
          h('button', { class: 'btn ' + (wiz.step === 4 ? 'btn-accent btn-lg' : 'btn-primary'), type: 'button', onclick: next },
            wiz.step === 4 ? [icon('spark', 18), 'Create my ads'] : ['Continue', icon('arrow', 16)]))),
      h('div', { class: 'wz-preview' }, h('span', { class: 'label' }, 'Live preview'), pvBox, sumBox))));
  if (wiz.step === 0) document.getElementById('f-name')?.focus();
}

/* =============================================================== CAMPAIGN */
const campView = { filter: 'all' };

async function campaignPage(id) {
  loadingPage('dashboard');
  const [data, analytics] = await Promise.all([
    api('/campaigns/' + id).then(async (r) => { await refreshMe(); return r; }),
    api(`/analytics?days=14&campaignId=${id}`).catch(() => null),
  ]);
  renderCampaign(id, data, analytics);
}

function renderCampaign(id, { campaign: c, ads, activity, metrics: m, assets = [] }, analytics) {
  const reload = async () => renderCampaign(id, await api('/campaigns/' + id), analytics);
  const act = async (fn, okMsg) => { try { await fn(); await reload(); if (okMsg) toast(okMsg, 'ok'); } catch (x) { toast(x.message, 'err'); } };

  const approved = ads.filter((a) => a.status === 'approved').length;
  const pending = ads.filter((a) => a.status === 'pending').length;

  const neededCents = Math.round(c.dailyBudget * 100);
  const enoughCredit = (me.creditCents || 0) >= neededCents;
  const launch = async () => {
    try { const r = await api(`/campaigns/${id}/launch`, { method: 'POST' }); toast(r.status === 'admin_review' ? 'Sent to Zenad AI for a final check. We will email you when your ads are running.' : r.status === 'live' ? 'Campaign resumed.' : 'Saved.', 'ok'); await campaignPage(id); }
    catch (x) {
      toast(x.message, 'err');
      if (x.data && x.data.upgrade) location.hash = '#/plans';
      if (x.status === 402) location.hash = '#/billing/' + Math.max(Math.ceil((neededCents - (x.data.balanceCents || 0)) / 100), 0);
    }
  };
  const approveAll = () => act(() => api(`/campaigns/${id}/ads/approve-all`, { method: 'POST' }), 'All ads approved. Send them for final review when you are ready.');

  const stat = (ic, k, v) => h('div', { class: 'card stat' }, h('div', { class: 'k' }, icon(ic, 16), k), h('div', { class: 'v' }, v));

  const adCard = (a) => {
    const script = h('p', { class: 'script' }, a.script);
    const more = h('button', { class: 'link-btn', type: 'button', onclick: () => { script.classList.toggle('open'); board.hidden = !board.hidden; more.textContent = board.hidden ? 'Show script and storyboard' : 'Hide details'; } }, 'Show script and storyboard');
    const board = h('div', { class: 'storyboard' }, a.storyboard.map((s) => h('div', { class: 'scene' }, h('span', { class: 'n' }, s.scene), h('p', {}, s.visual, h('em', {}, '"' + s.voiceover + '"')))));
    board.hidden = true;
    const review = (decision) => act(() => api(`/campaigns/${id}/ads/${a.id}/review`, { method: 'POST', body: { decision } }), decision === 'approve' ? 'Ad approved.' : 'Ad rejected.');
    return h('div', { class: 'card ad-card' },
      phone({ brand: c.brandName, platform: a.platform, hook: a.hook, captions: a.captions, cta: a.cta, image: a.imageUrl }),
      h('div', { class: 'ad-info' },
        h('div', { class: 'top' }, plat(a.platform), pill(a.status)),
        h('div', {}, h('div', { class: 'label-sm' }, 'Hook'), h('div', { class: 'hook-text' }, a.hook)),
        script, board, more,
        a.flagNote ? h('div', { class: 'flag' }, icon('flag', 15), a.flagNote) : null,
        a.status !== 'flagged' && c.status === 'review' ? h('div', { class: 'ad-actions' },
          h('button', { class: 'btn btn-sm btn-ok', disabled: a.status === 'approved', onclick: () => review('approve') }, icon('check', 15), a.status === 'approved' ? 'Approved' : 'Approve'),
          h('button', { class: 'btn btn-sm btn-bad', disabled: a.status === 'rejected', onclick: () => review('reject') }, icon('x', 15), 'Reject')) : null));
  };

  const platformsUsed = [...new Set(ads.map((a) => a.platform))];
  const grid = h('div', { class: 'ads-grid' });
  const seg = h('div', { class: 'seg', role: 'tablist' });
  const paintAds = () => {
    const list = campView.filter === 'all' ? ads : ads.filter((a) => a.platform === campView.filter);
    grid.replaceChildren(...(list.length ? list.map(adCard) : [h('p', { class: 'muted' }, 'No ads for this platform.')]));
    seg.replaceChildren(...[['all', `All (${ads.length})`], ...platformsUsed.map((p) => [p, `${PLATFORMS[p].name} (${ads.filter((a) => a.platform === p).length})`])].map(([k, label]) =>
      h('button', { class: campView.filter === k ? 'on' : '', role: 'tab', onclick: () => { campView.filter = k; paintAds(); } }, label)));
  };
  if (campView.filter !== 'all' && !platformsUsed.includes(campView.filter)) campView.filter = 'all';
  paintAds();

  const isOn = c.status === 'live';
  const launched = !!c.launchedAt;
  const launchCard = () => {
    const where = platformList(c.platforms);
    const st = c.status;
    const title = isOn ? 'Your campaign is live' : st === 'admin_review' ? 'In final review' : st === 'awaiting_credit' ? 'Waiting for ad credit' : st === 'completed' ? 'Campaign completed' : st === 'paused' ? 'Campaign paused' : 'Approve your ads';
    const text = isOn ? `Zenad AI is running your approved ads on ${where} and optimizing them every hour.`
      : st === 'admin_review' ? 'You approved your ads. Zenad AI is doing a final check. We will email you as soon as they are running.'
        : st === 'awaiting_credit' ? (c.adminApprovedAt ? `Your ads are approved. The campaign starts as soon as you have at least ${usd(neededCents)} of ad credit.` : `Zenad AI writes the ads as soon as you have at least ${usd(neededCents)} of ad credit.`)
          : st === 'completed' ? `This campaign ran for its full ${c.durationDays || ''} days and has ended.`
            : st === 'paused' ? 'Nothing is being spent. Resume any time.'
              : `Preview each ad and approve the ones you like, or approve all. Then send them for a final check. Zenad runs them on ${where}, no ad accounts needed.`;
    const steps = h('ol', { class: 'flow-mini' }, [['Approve ads', approved > 0 || !!c.submittedAt], ['Final review', !!c.adminApprovedAt], ['Running', launched]].map(([t, done], i) =>
      h('li', { class: done ? 'done' : '' }, h('span', {}, done ? icon('check', 11) : String(i + 1)), t)));
    let action;
    if (st === 'review') {
      action = !enoughCredit
        ? h('a', { class: 'btn btn-accent btn-block', href: '#/billing/' + Math.ceil((neededCents - (me.creditCents || 0)) / 100) }, icon('wallet', 16), 'Buy ad credit first')
        : h('button', { class: 'btn btn-accent btn-block', disabled: !approved, onclick: launch }, icon('shield', 16), approved ? `Send ${approved} ad${approved === 1 ? '' : 's'} for final review` : 'Approve at least one ad');
    } else if (st === 'paused') {
      action = h('button', { class: 'btn btn-accent btn-block', onclick: launch }, icon('play', 16), 'Resume campaign');
    } else if (st === 'awaiting_credit') {
      action = h('a', { class: 'btn btn-accent btn-block', href: '#/billing/' + Math.max(1, Math.ceil((neededCents - (me.creditCents || 0)) / 100)) }, icon('wallet', 16), 'Buy ad credit');
    } else {
      action = h('button', { class: 'btn btn-accent btn-block', disabled: true }, icon(isOn ? 'play' : st === 'admin_review' ? 'shield' : 'check', 16), isOn ? 'Running' : st === 'admin_review' ? 'Waiting for Zenad AI' : 'Finished');
    }
    return h('div', { class: 'card launch-card' },
      h('h3', {}, title), steps, h('p', {}, text),
      c.reviewNote && st === 'review' ? h('div', { class: 'note warn' }, icon('flag', 16), h('span', {}, h('b', {}, 'Changes requested: '), c.reviewNote)) : null,
      h('div', { class: 'row between' }, h('span', {}, 'Approved ads'), h('b', {}, `${approved} of ${ads.length}`)),
      progress,
      h('div', { class: 'row between credit-line' }, h('span', {}, 'Ad credit'), h('b', {}, usd(me.creditCents))),
      launched ? h('div', { class: 'row between' }, h('span', {}, 'Spent so far'), h('b', {}, usd(c.spendCents))) : null,
      launched ? h('div', { class: 'row between' }, h('span', {}, me.engineName || 'AI engine'), h('b', {}, `worked ${c.aiRuns || 0} time${c.aiRuns === 1 ? '' : 's'}`)) : null,
      h('p', { class: 'small muted' }, `Your ads spend ${usd(neededCents)} a day from your ad credit, a little at a time through the day, so your balance goes down while they run${c.durationDays ? `, for ${c.durationDays} days (${usd(neededCents * c.durationDays)} in total)` : ''}. If credit runs out, the ads pause and continue after a top-up.`),
      action);
  };
  const progress = h('div', { class: 'progress' }, h('i'));
  requestAnimationFrame(() => { progress.firstChild.style.width = (ads.length ? Math.round((approved / ads.length) * 100) : 0) + '%'; });

  mount(shell('dashboard',
    h('a', { class: 'crumb', href: '#/dashboard' }, icon('back', 15), 'All campaigns'),
    h('div', { class: 'camp-head' },
      h('div', { class: 'camp-title' }, h('span', { class: 'logo' }, initial(c.brandName)),
        h('div', {}, h('h1', {}, c.brandName), h('div', { class: 'meta' }, pill(c.status), c.partnerName ? h('span', { class: 'pill plain' }, icon('store', 12), 'From ' + c.partnerName) : null, h('span', {}, (GOALS[c.goal] || [c.goal])[0]), h('span', {}, '·'), h('span', {}, money(c.dailyBudget) + ' / day'), h('span', {}, '·'), h('span', {}, STYLES[c.style] ? STYLES[c.style][0] : c.style)))),
      h('div', { class: 'row' },
        pending && c.status === 'review' ? h('button', { class: 'btn btn-ghost', onclick: approveAll }, icon('check', 16), `Approve all (${pending})`) : null,
        isOn ? h('button', { class: 'btn btn-ghost', onclick: () => act(() => api(`/campaigns/${id}/pause`, { method: 'POST' }), 'Campaign paused.') }, icon('pause', 16), 'Pause') : null)),
    analytics ? h('section', { class: 'camp-analytics' }, analyticsView(analytics, { onRange: null })) : null,
    h('div', { class: 'camp-layout' },
      h('div', {},
        c.audienceSummary ? h('div', { class: 'card audience' }, h('span', { class: 'icn' }, icon('users', 20)), h('div', {}, h('b', {}, 'Who these ads will reach'), h('p', {}, c.audienceSummary))) : null,
        h('div', { class: 'section-bar' }, h('h2', {}, 'Your ads'), seg),
        grid),
      h('div', { class: 'side-col' },
        launchCard(),
        h('div', { class: 'card' },
          h('h3', {}, 'Your images'),
          assets.length ? h('div', { class: 'res-grid' }, assets.map((a) => h('figure', {}, h('img', { src: a.url, alt: a.name || 'Campaign image', loading: 'lazy' }), h('figcaption', {}, ASSET_KINDS[a.kind]))))
            : h('p', { class: 'muted small' }, 'No images were added to this campaign.')),
        h('div', { class: 'card' },
          h('h3', {}, 'Where your ads run'),
          h('div', { class: 'stack' }, c.platforms.map((p) => h('div', { class: 'row between' }, plat(p), h('span', { class: 'muted small' }, isOn ? 'Running' : launched ? 'Paused' : 'Not launched'))))),
        h('div', { class: 'card' },
          h('h3', {}, 'Activity'),
          activity.length ? h('ul', { class: 'timeline' }, activity.map((a) => h('li', {}, a.message, h('small', {}, ago(a.at))))) : h('p', { class: 'muted' }, 'No activity yet.'))))));
}

/* ================================================================ API KEYS */
async function copyText(text, btn) {
  try { await navigator.clipboard.writeText(text); }
  catch {
    const t = h('textarea', {}); t.value = text; document.body.append(t); t.select();
    try { document.execCommand('copy'); } catch { /* ignore */ } t.remove();
  }
  if (btn) { const old = [...btn.childNodes]; btn.replaceChildren(icon('check', 15), 'Copied'); setTimeout(() => btn.replaceChildren(...old), 1600); }
  toast('Copied to clipboard.', 'ok');
}
const copyBtn = (getText, label = 'Copy', cls = 'btn-ghost') => {
  const b = h('button', { class: 'btn btn-sm ' + cls, type: 'button' }, icon('copy', 15), label);
  b.addEventListener('click', async () => { try { copyText(typeof getText === 'function' ? await getText() : getText, b); } catch (x) { toast(x.message, 'err'); } });
  return b;
};
const codeBlock = (text, lang) => h('div', { class: 'code' }, h('div', { class: 'code-head' }, h('span', {}, lang || 'code'), copyBtn(text)), h('pre', {}, text));

function keyReveal(secret) {
  return h('div', { class: 'keybox' },
    h('div', { class: 'keybox-top' }, h('span', { class: 'label' }, 'Your API key'), copyBtn(secret, 'Copy key', 'btn-primary')),
    h('code', { class: 'keyval' }, secret),
    h('div', { class: 'note' }, icon('lock', 16), h('span', {}, 'Keep this key private. Anyone with it can access your Zenad AI account through the API. You can view, copy or revoke it any time under API keys.')));
}

function apiGuide() {
  const base = location.origin + '/api/v1';
  const curl = `curl ${base}/me \\\n  -H "Authorization: Bearer YOUR_API_KEY"`;
  const js = `const res = await fetch("${base}/me", {\n  headers: { Authorization: "Bearer " + process.env.ZENAD_API_KEY },\n});\nconst data = await res.json();\n// data.ok === true when the key is valid`;
  const reply = `{\n  "ok": true,\n  "account": { "id": "…", "email": "you@business.com", "name": "…", "plan": "trial" },\n  "key": { "name": "My key", "preview": "zk_live_7Hq2…" }\n}`;
  return h('div', { class: 'guide' },
    h('ol', { class: 'guide-steps' },
      h('li', {}, 'Create a key here and copy it.'),
      h('li', {}, 'Paste it into the other platform (for example its "Zenad AI API key" setting).'),
      h('li', {}, 'That platform sends the key in the Authorization header on every request:')),
    codeBlock(curl, 'Check a key (curl)'),
    codeBlock(js, 'Same in JavaScript (server side)'),
    codeBlock(reply, 'Reply when the key is valid'),
    h('div', { class: 'endpoints' },
      [['GET', '/me', 'Check the key and get the account it belongs to'], ['GET', '/campaigns', 'List the account\'s campaigns']]
        .map(([m, p, d]) => h('div', { class: 'ep' }, h('span', { class: 'method m-' + m.toLowerCase() }, m), h('div', {}, h('code', { class: 'mono' }, base + p), h('small', {}, d))))),
    h('p', { class: 'hint' }, 'A wrong or revoked key gets 401 Unauthorized. Keep keys on servers, not in public website code.'));
}

/* first step after signup */
const setup = { secret: null };
function setupPage() {
  const STEPS = ['Create your API key', 'Create your first campaign'];
  const step = setup.secret ? 1 : 0;
  const bar = h('div', { class: 'setup-steps' }, STEPS.map((t, i) => h('div', { class: 'ss' + (i === step ? ' on' : i < step ? ' done' : '') },
    h('span', { class: 'n' }, i < step ? icon('check', 13) : String(i + 1)), h('span', {}, t))));
  const err = h('div', { class: 'error', role: 'alert' });
  const name = h('input', { class: 'input', id: 'key-name', maxlength: 60, value: 'My key' });
  const gen = h('button', { class: 'btn btn-accent btn-lg', type: 'button' }, icon('key', 18), 'Generate my API key');
  gen.addEventListener('click', async () => {
    err.replaceChildren(); gen.disabled = true;
    try {
      const r = await api('/keys', { method: 'POST', body: { name: name.value.trim() || 'My key' } });
      setup.secret = r.secret; me.setup.hasKey = true; setupPage();
    } catch (x) { err.append(icon('info', 16), x.message); gen.disabled = false; }
  });
  const body = setup.secret
    ? h('div', { class: 'card setup-card' },
      h('div', { class: 'setup-icon ok' }, icon('check', 30)),
      h('h1', {}, 'Your API key is ready'),
      h('p', { class: 'muted lead' }, 'Copy it and paste it into the platform you want to connect with Zenad AI.'),
      keyReveal(setup.secret),
      h('div', { class: 'setup-foot' },
        h('a', { class: 'btn btn-ghost', href: '#/keys', onclick: () => { setup.secret = null; } }, 'Manage API keys'),
        h('a', { class: 'btn btn-primary btn-lg', href: '#/new', onclick: () => { setup.secret = null; } }, 'Create my first campaign', icon('arrow', 16))))
    : h('div', { class: 'card setup-card' },
      h('div', { class: 'setup-icon' }, icon('key', 30)),
      h('h1', {}, 'First, create your API key'),
      h('p', { class: 'muted lead' }, 'Your API key connects your other platforms to your Zenad AI account, so they can work together.'),
      err,
      h('div', { class: 'field' }, h('label', { for: 'key-name' }, 'Key name'), name, h('span', { class: 'hint' }, 'A label to help you recognise it, e.g. the platform you will use it on.')),
      gen);
  mount(h('div', { class: 'setup' },
    h('header', { class: 'setup-top' }, brandMark(), bar, h('span', { class: 'muted' }, me.email)),
    h('main', { class: 'setup-main' }, body)));
  if (!setup.secret) name.focus();
}

/* API keys page */
const keysView = { newSecret: null, shown: {}, confirmRevoke: null, creating: false };
async function keysPage() {
  loadingPage('keys');
  const { keys } = await api('/keys');
  const rerender = () => keysPage().catch((x) => toast(x.message, 'err'));
  const reveal = async (id) => keysView.shown[id] || (keysView.shown[id] = (await api(`/keys/${id}/reveal`)).secret);

  const nameIn = h('input', { class: 'input', id: 'new-key-name', maxlength: 60, placeholder: 'e.g. My Shopify app' });
  const createBox = keysView.creating ? h('div', { class: 'card card-pad create-key' },
    h('div', { class: 'field' }, h('label', { for: 'new-key-name' }, 'Name for the new key'), nameIn),
    h('div', { class: 'row' },
      h('button', { class: 'btn btn-accent', onclick: async (e) => {
        e.currentTarget.disabled = true;
        try { const r = await api('/keys', { method: 'POST', body: { name: nameIn.value.trim() || 'My key' } }); keysView.newSecret = r.secret; keysView.creating = false; me.setup.hasKey = true; rerender(); }
        catch (x) { toast(x.message, 'err'); e.currentTarget.disabled = false; }
      } }, icon('key', 16), 'Generate key'),
      h('button', { class: 'btn btn-quiet', onclick: () => { keysView.creating = false; rerender(); } }, 'Cancel'))) : null;

  const keyCard = (k) => {
    const shown = keysView.shown[k.id];
    const confirming = keysView.confirmRevoke === k.id;
    const toggle = h('button', { class: 'btn btn-sm btn-ghost', type: 'button' }, icon('eye', 15), shown ? 'Hide' : 'Show');
    toggle.addEventListener('click', async () => {
      if (shown) { delete keysView.shown[k.id]; return rerender(); }
      try { await reveal(k.id); rerender(); } catch (x) { toast(x.message, 'err'); }
    });
    return h('div', { class: 'card key-card' },
      h('div', { class: 'key-top' },
        h('span', { class: 'key-ic' }, icon('key', 18)),
        h('div', {}, h('b', {}, k.name), h('small', { class: 'muted' }, `Created ${ago(k.createdAt)} · ${k.lastUsedAt ? 'last used ' + ago(k.lastUsedAt) : 'never used'}`))),
      h('code', { class: 'keyval' + (shown ? '' : ' masked') }, shown || k.preview),
      k.connectedStore ? h('div', { class: 'conn-store' }, icon('link', 16),
        h('div', {}, h('b', {}, `Connected: ${k.connectedStore.partner}${k.connectedStore.storeName ? ' · ' + k.connectedStore.storeName : ''}`),
          h('small', {}, [k.connectedStore.storeUrl, `${k.connectedStore.campaignCount || 0} campaign${k.connectedStore.campaignCount === 1 ? '' : 's'}`, k.connectedStore.lastSeenAt ? 'active ' + ago(k.connectedStore.lastSeenAt) : null].filter(Boolean).join(' · ')))) : null,
      h('div', { class: 'row' }, toggle, copyBtn(() => reveal(k.id), 'Copy key', 'btn-primary'),
        h('span', { class: 'grow' }),
        confirming
          ? [h('button', { class: 'btn btn-sm btn-quiet', onclick: () => { keysView.confirmRevoke = null; rerender(); } }, 'Cancel'),
            h('button', { class: 'btn btn-sm btn-bad', onclick: async () => { try { await api('/keys/' + k.id, { method: 'DELETE' }); delete keysView.shown[k.id]; keysView.confirmRevoke = null; toast('Key revoked. Platforms using it are disconnected.', 'ok'); rerender(); } catch (x) { toast(x.message, 'err'); } } }, 'Yes, revoke')]
          : h('button', { class: 'btn btn-sm btn-quiet', onclick: () => { keysView.confirmRevoke = k.id; rerender(); } }, 'Revoke')));
  };

  mount(shell('keys',
    h('div', { class: 'page-head' },
      h('div', {}, h('h1', {}, 'API keys'), h('p', {}, 'Use a key to connect another platform to your Zenad AI account.')),
      h('button', { class: 'btn btn-accent', onclick: () => { keysView.creating = true; rerender(); } }, icon('plus', 18), 'Create API key')),
    createBox,
    keysView.newSecret ? h('div', { class: 'card card-pad' }, keyReveal(keysView.newSecret), h('div', { class: 'row end mt-sm' }, h('button', { class: 'btn btn-primary btn-sm', onclick: () => { keysView.newSecret = null; rerender(); } }, 'Done'))) : null,
    keys.length ? h('div', { class: 'key-grid' }, keys.map(keyCard))
      : h('div', { class: 'card empty sm' }, h('div', { class: 'art' }, icon('key', 34)), h('h2', {}, 'No API keys yet'), h('p', {}, 'Create a key to connect another platform.'), h('button', { class: 'btn btn-primary', onclick: () => { keysView.creating = true; rerender(); } }, 'Create API key')),
    h('div', { class: 'card card-pad mt' }, h('h2', { class: 'mb' }, 'How the connection works'), apiGuide())));
}

/* ========================================================= IMAGE UPLOADER */
const ASSET_KINDS = { product: 'Product', lifestyle: 'Lifestyle', logo: 'Logo' };
const MAX_IMAGES_ALL = 12;
const maxImages = () => Math.min(MAX_IMAGES_ALL, (me && me.limits && me.limits.imagesPerCampaign) || MAX_IMAGES_ALL);
let libraryCache = null;

async function uploadImage(file, kind) {
  const res = await fetch('/api/assets?kind=' + kind, {
    method: 'POST', credentials: 'same-origin',
    headers: { 'Content-Type': file.type || 'application/octet-stream', 'X-Zenad': '1', 'X-File-Name': file.name.replace(/[^\w .()-]/g, '').slice(0, 120) },
    body: file,
  }).catch(() => { throw new Error('Cannot reach the Zenad AI server. Start it with "npm run dev" and try again.'); });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Upload failed.');
  return data.asset;
}

function imagePicker(d, onChange) {
  const root = h('div', { class: 'picker' });
  const pending = [];
  const input = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp,image/gif', multiple: true, class: 'sr', id: 'img-input' });

  const addFiles = async (files) => {
    const list = [...files].filter((f) => /^image\//.test(f.type));
    if (!list.length) return toast('Please choose JPG, PNG, WEBP or GIF images.', 'err');
    for (const f of list) {
      if (d.assets.length + pending.length >= maxImages()) { toast(`Your plan allows ${maxImages()} images per campaign.`, 'err'); break; }
      if (f.size > 8 * 1024 * 1024) { toast(`${f.name} is larger than 8 MB.`, 'err'); continue; }
      const kind = d.assets.length + pending.length === 0 ? 'product' : 'product';
      const p = { name: f.name }; pending.push(p); paint();
      try {
        const a = await uploadImage(f, kind);
        d.assets.push(a); if (libraryCache) libraryCache.unshift(a);
      } catch (x) { toast(x.message, 'err'); }
      pending.splice(pending.indexOf(p), 1); paint(); onChange();
    }
  };
  input.addEventListener('change', () => { addFiles(input.files); input.value = ''; });

  const drop = h('label', { class: 'dropzone', for: 'img-input', tabindex: 0 },
    h('span', { class: 'dz-ic' }, icon('image', 26)),
    h('b', {}, 'Drop images here or click to upload'),
    h('small', {}, 'Product photos, your logo, lifestyle shots. JPG, PNG, WEBP or GIF, up to 8 MB each.'));
  drop.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); input.click(); } });
  ['dragenter', 'dragover'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('over'); }));
  ['dragleave', 'drop'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove('over'); }));
  drop.addEventListener('drop', (e) => addFiles(e.dataTransfer.files));

  const grid = h('div', { class: 'thumbs' });
  const lib = h('div', {});

  function tile(a) {
    const kinds = h('div', { class: 'kind-seg' }, Object.entries(ASSET_KINDS).map(([k, label]) => h('button', {
      type: 'button', class: a.kind === k ? 'on' : '',
      onclick: async () => { a.kind = k; paint(); onChange(); api('/assets/' + a.id, { method: 'PATCH', body: { kind: k } }).catch(() => {}); },
    }, label)));
    return h('div', { class: 'thumb' },
      h('div', { class: 'thumb-img' }, h('img', { src: a.url, alt: a.name || 'Uploaded image', loading: 'lazy' }),
        h('button', { class: 'thumb-x', type: 'button', 'aria-label': 'Remove image', onclick: () => { d.assets = d.assets.filter((x) => x.id !== a.id); paint(); onChange(); } }, icon('x', 14))),
      kinds);
  }

  function paint() {
    grid.replaceChildren(...d.assets.map(tile), ...pending.map((p) => h('div', { class: 'thumb' }, h('div', { class: 'thumb-img loading' }, h('div', { class: 'spinner' })), h('small', { class: 'muted' }, 'Uploading…'))));
    grid.hidden = !d.assets.length && !pending.length;
    const unused = (libraryCache || []).filter((a) => !d.assets.some((x) => x.id === a.id)).slice(0, 12);
    lib.replaceChildren(...(unused.length ? [h('span', { class: 'label' }, 'Or reuse your earlier images'),
      h('div', { class: 'lib' }, unused.map((a) => h('button', { type: 'button', class: 'lib-item', title: 'Add this image', onclick: () => {
        if (d.assets.length >= maxImages()) return toast(`Your plan allows ${maxImages()} images per campaign.`, 'err');
        d.assets.push(a); paint(); onChange();
      } }, h('img', { src: a.url, alt: a.name || 'Earlier image', loading: 'lazy' }), h('span', {}, icon('plus', 14)))))] : []));
  }
  if (!libraryCache) api('/assets').then((r) => { libraryCache = r.assets; paint(); }).catch(() => { libraryCache = []; });
  paint();
  root.append(input, drop, grid, lib);
  return root;
}


/* ============================================================== ANALYTICS */
const METRICS = {
  spend: { label: 'Spend', fmt: (v) => money(v, 2) },
  impressions: { label: 'Views', fmt: (v) => compact(v) },
  clicks: { label: 'Visits', fmt: (v) => compact(v) },
  results: { label: 'Sales', fmt: (v) => num(v) },
};
function compact(n) {
  n = Number(n || 0);
  if (n >= 1e6) return (n / 1e6).toFixed(1).replace(/\.0$/, '') + 'M';
  if (n >= 1e4) return (n / 1e3).toFixed(1).replace(/\.0$/, '') + 'K';
  return n.toLocaleString();
}
const shortDate = (iso) => new Date(iso + 'T00:00:00Z').toLocaleDateString(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' });

function svgEl(tag, attrs = {}, ...kids) {
  const el = document.createElementNS(SVGNS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v != null) el.setAttribute(k, v);
  kids.flat().forEach((k) => k != null && el.append(k.nodeType ? k : document.createTextNode(String(k))));
  return el;
}
function niceMax(v) {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v)); const n = v / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p;
}

let chartSeq = 0;
function lineChart(series, key) {
  const fmt = METRICS[key].fmt;
  const W = 760, H = 260, L = 58, R = 16, T = 18, B = 34;
  const vals = series.map((d) => d[key]);
  const max = niceMax(Math.max(...vals, 0));
  const x = (i) => L + (series.length < 2 ? 0 : (i / (series.length - 1)) * (W - L - R));
  const y = (v) => T + (1 - v / max) * (H - T - B);
  const id = 'cg' + (++chartSeq);
  const pts = vals.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`);
  const grid = [0, 0.25, 0.5, 0.75, 1].map((f) => svgEl('g', {},
    svgEl('line', { x1: L, x2: W - R, y1: y(max * f), y2: y(max * f), class: 'ch-grid' }),
    svgEl('text', { x: L - 10, y: y(max * f) + 4, 'text-anchor': 'end', class: 'ch-ax' }, fmt(max * f))));
  const step = Math.max(1, Math.ceil(series.length / 7));
  const xl = series.map((d, i) => (i % step === 0 || i === series.length - 1) && (i === series.length - 1 || series.length - 1 - i >= step)
    ? svgEl('text', { x: x(i), y: H - 10, 'text-anchor': i === 0 ? 'start' : i === series.length - 1 ? 'end' : 'middle', class: 'ch-ax' }, shortDate(d.date)) : null);
  const guide = svgEl('line', { y1: T, y2: H - B, class: 'ch-guide', visibility: 'hidden' });
  const dot = svgEl('circle', { r: 5, class: 'ch-dot', visibility: 'hidden' });
  const svg = svgEl('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart', role: 'img', 'aria-label': `${METRICS[key].label} per day` },
    svgEl('defs', {}, svgEl('linearGradient', { id, x1: 0, y1: 0, x2: 0, y2: 1 },
      svgEl('stop', { offset: '0%', 'stop-color': '#5b46ff', 'stop-opacity': '0.22' }), svgEl('stop', { offset: '100%', 'stop-color': '#5b46ff', 'stop-opacity': '0' }))),
    grid, xl,
    svgEl('path', { d: `M${x(0)},${y(0)} L${pts.join(' L')} L${x(series.length - 1)},${y(0)} Z`, fill: `url(#${id})` }),
    svgEl('path', { d: `M${pts.join(' L')}`, class: 'ch-line' }),
    guide, dot);
  const tip = h('div', { class: 'ch-tip', hidden: true });
  const wrap = h('div', { class: 'chart-wrap' }, svg, tip);
  svg.addEventListener('mousemove', (e) => {
    const r = svg.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    const i = Math.max(0, Math.min(series.length - 1, Math.round(((px - L) / (W - L - R)) * (series.length - 1))));
    guide.setAttribute('x1', x(i)); guide.setAttribute('x2', x(i)); guide.setAttribute('visibility', 'visible');
    dot.setAttribute('cx', x(i)); dot.setAttribute('cy', y(vals[i])); dot.setAttribute('visibility', 'visible');
    tip.replaceChildren(h('small', {}, shortDate(series[i].date)), h('b', {}, fmt(vals[i])));
    tip.hidden = false;
    tip.style.left = (x(i) / W) * 100 + '%';
    tip.style.top = (y(vals[i]) / H) * 100 + '%';
  });
  svg.addEventListener('mouseleave', () => { guide.setAttribute('visibility', 'hidden'); dot.setAttribute('visibility', 'hidden'); tip.hidden = true; });
  return wrap;
}

function delta(cur, prev, lowerIsBetter) {
  if (prev == null || cur == null || !prev) return null;
  const pct = ((cur - prev) / prev) * 100;
  if (!isFinite(pct) || Math.abs(pct) < 0.5) return h('span', { class: 'delta flat' }, '0%');
  const good = lowerIsBetter ? pct < 0 : pct > 0;
  return h('span', { class: 'delta ' + (good ? 'up' : 'down') }, (pct > 0 ? '▲ ' : '▼ ') + Math.abs(pct).toFixed(0) + '%');
}

const analyticsState = { metric: 'results', days: 30, campaignId: '' };

function analyticsView(data, { compactView = false, onRange } = {}) {
  const t = data.totals, p = data.previous;
  const kpi = (ic, label, value, d, hint) => h('div', { class: 'card stat' }, h('div', { class: 'k' }, icon(ic, 16), label), h('div', { class: 'v' }, value), h('div', { class: 's' }, d || null, d ? ' ' : null, hint));
  const prevLabel = `vs previous ${data.days} days`;
  const tiles = h('div', { class: 'stats' },
    kpi('wallet', 'Ad spend', money(t.spend, 2), delta(t.spend, p.spend), 'Taken from your ad credit'),
    kpi('eye', 'Views', compact(t.impressions), delta(t.impressions, p.impressions), t.cpm != null ? `${cost(t.cpm)} per 1,000 views` : t.impressions ? 'No spend yet' : prevLabel),
    kpi('cursor', 'Visits', compact(t.clicks), delta(t.clicks, p.clicks), t.cpc != null ? `${cost(t.cpc)} per visit · ${t.ctr}% of views` : `${t.ctr}% of views`),
    kpi('target', 'Sales', num(t.results), delta(t.results, p.results), t.clicks ? `${(t.results / t.clicks * 100).toFixed(2)}% of visits` : prevLabel),
    kpi('chart', 'Cost per sale', t.costPerResult == null ? '—' : cost(t.costPerResult), delta(t.costPerResult, p.costPerResult, true), t.cpc != null ? `${cost(t.cpc)} per visit` : t.clicks ? 'No spend yet' : 'No visits yet'));

  const chartBox = h('div', {});
  const seg = h('div', { class: 'seg' });
  const paintChart = () => {
    seg.replaceChildren(...Object.entries(METRICS).map(([k, m]) => h('button', { class: analyticsState.metric === k ? 'on' : '', onclick: () => { analyticsState.metric = k; paintChart(); } }, m.label)));
    chartBox.replaceChildren(lineChart(data.series, analyticsState.metric));
  };
  paintChart();
  const ranges = onRange ? h('div', { class: 'seg' }, [7, 14, 30, 90, 365].map((d) => {
    const locked = data.maxDays && d > data.maxDays;
    return h('button', { class: data.days === d ? 'on' : '', title: locked ? 'Upgrade your plan for longer history' : '', onclick: () => (locked ? (location.hash = '#/plans') : onRange(d)) }, locked ? icon('lock', 12) : null, d === 365 ? '1y' : d + 'd');
  })) : null;

  const maxSpend = Math.max(...data.byPlatform.map((b) => b.spend), 0.01);
  const platCard = h('div', { class: 'card card-pad' }, h('h3', { class: 'mb' }, 'By platform'),
    data.byPlatform.length ? h('div', { class: 'pbars' }, data.byPlatform.map((b) => {
      const bar = h('i'); requestAnimationFrame(() => { bar.style.width = Math.max(3, (b.spend / maxSpend) * 100) + '%'; });
      return h('div', { class: 'pbar' },
        h('div', { class: 'pbar-top' }, plat(b.platform), h('b', {}, money(b.spend, 2))),
        h('div', { class: 'pbar-track' }, bar),
        h('div', { class: 'pbar-meta' }, h('span', {}, compact(b.impressions) + ' views'), h('span', {}, compact(b.clicks) + ' visits'), h('span', {}, num(b.results) + ' sales'), h('span', {}, b.costPerResult != null ? cost(b.costPerResult) + ' / sale' : b.cpc != null ? cost(b.cpc) + ' / visit' : '—')));
    })) : h('p', { class: 'muted small' }, 'No delivery yet.'));

  const adsCard = h('div', { class: 'card table-card' },
    h('div', { class: 'table-head' }, h('h3', {}, 'Top ads'), h('span', { class: 'muted small' }, 'Ranked by sales')),
    data.topAds.length ? h('table', { class: 'list' },
      h('thead', {}, h('tr', {}, h('th', {}, 'Ad'), h('th', { class: 'hide-sm' }, 'Views'), h('th', { class: 'hide-sm' }, 'Visits'), h('th', {}, 'Sales'), h('th', { class: 'hide-sm' }, 'Cost / sale'))),
      h('tbody', {}, data.topAds.map((a) => h('tr', { onclick: () => { location.hash = '#/campaign/' + a.campaignId; } },
        h('td', { 'data-label': 'Ad' }, h('div', { class: 'ad-cell' },
          a.imageUrl ? h('img', { src: a.imageUrl, alt: a.hook || 'Ad preview', loading: 'lazy', onerror: function () { this.replaceWith(h('span', { class: 'ad-cell-ph' }, icon('film', 16))); } }) : h('span', { class: 'ad-cell-ph' }, icon('film', 16)),
          h('div', {}, h('b', {}, a.hook), plat(a.platform)))),
        h('td', { class: 'hide-sm', 'data-label': 'Views' }, compact(a.impressions)), h('td', { class: 'hide-sm', 'data-label': 'Visits' }, compact(a.clicks)),
        h('td', { 'data-label': 'Sales' }, h('b', {}, num(a.results))), h('td', { class: 'hide-sm', 'data-label': 'Cost / sale' }, a.costPerResult != null ? cost(a.costPerResult) : a.cpc != null ? h('span', { class: 'muted' }, `${cost(a.cpc)} / visit`) : '—')))))
      : h('div', { class: 'card-pad' }, h('p', { class: 'muted small' }, 'Your best ads will appear here.')));

  // Store traffic from connected stores (e.g. Shoplinea): where buyers come from.
  const stores = (data.stores || []).filter((st) => st.salesByCountry.length || st.syncedAt);
  const countries = data.trafficCountries || [];
  const maxSales = Math.max(1, ...stores.flatMap((st) => st.salesByCountry.map((c) => c.sales)));
  const storeCard = !compactView && (stores.length || countries.length) ? h('div', { class: 'card card-pad' },
    h('div', { class: 'section-bar' }, h('div', {}, h('h3', {}, 'Store traffic by country'), h('p', { class: 'muted small' }, 'Reported by your connected store')), h('span', { class: 'pill plain' }, icon('store', 12), stores[0] ? stores[0].partner : 'Store')),
    stores.map((st) => h('div', { class: 'country-block' },
      h('div', { class: 'row between mb-sm' }, h('b', {}, st.storeName || st.partner), h('small', { class: 'muted' }, st.syncedAt ? 'Updated ' + ago(st.syncedAt) : '')),
      st.salesByCountry.length ? h('div', { class: 'pbars' }, st.salesByCountry.slice(0, 8).map((c) => {
        const bar = h('i'); requestAnimationFrame(() => { bar.style.width = Math.max(3, (c.sales / maxSales) * 100) + '%'; });
        return h('div', { class: 'pbar' }, h('div', { class: 'pbar-top' }, h('span', { class: 'row' }, icon('globe', 15), c.country), h('b', {}, num(c.sales) + ' sales')), h('div', { class: 'pbar-track' }, bar));
      })) : h('p', { class: 'muted small' }, 'No sales by country yet.'))),
    countries.length ? h('div', { class: 'mt-sm' }, h('small', { class: 'muted block mb-sm' }, 'Countries your campaigns reach'), h('div', { class: 'chips' }, countries.map((c) => h('span', { class: 'chip static' }, c.country)))) : null) : null;

  return [
    tiles,
    h('div', { class: 'card card-pad chart-card' },
      h('div', { class: 'section-bar' }, h('h3', {}, 'Performance over time'), h('div', { class: 'row' }, seg, ranges)),
      chartBox),
    h('div', { class: compactView ? 'stack' : 'two-col-eq' }, platCard, compactView ? null : adsCard),
    storeCard,
  ];
}

async function analyticsPage() {
  loadingPage('analytics');
  const q = `?days=${analyticsState.days}` + (analyticsState.campaignId ? `&campaignId=${analyticsState.campaignId}` : '');
  const data = await api('/analytics' + q);
  const select = h('select', { class: 'input select-sm', 'aria-label': 'Campaign' },
    h('option', { value: '' }, 'All campaigns'),
    data.campaigns.map((c) => h('option', { value: c.id }, c.name)));
  select.value = analyticsState.campaignId;
  select.addEventListener('change', () => { analyticsState.campaignId = select.value; analyticsPage(); });
  const hasData = data.series.some((d) => d.impressions || d.spend);
  mount(shell('analytics',
    h('div', { class: 'page-head' },
      h('div', {}, h('h1', {}, 'Analytics'), h('p', {}, 'How your ads perform across every platform.')),
      h('div', { class: 'row' }, select)),
    hasData ? null : h('div', { class: 'note mb-lg' }, icon('info', 16), h('span', {}, data.campaigns.length ? 'No ads have been delivered yet, so all numbers are 0. They update as your ads run.' : 'You have no campaigns yet, so all numbers are 0. Create and launch a campaign to start.')),
    analyticsView(data, { onRange: (d) => { analyticsState.days = d; analyticsPage(); } })));
}


/* ================================================================== PLANS */
const PLAN_ROWS = [
  ['AI engine', (l, p) => p.engine.name],
  ['AI works on your ads', (l, p) => `${p.engine.runsPerDay}× a day`],
  ['Ad versions per platform', (l, p) => String(p.engine.adsPerPlatform)],
  ['Risky wording rewritten for you', (l, p) => p.engine.safeRewrite],
  ['Running campaigns at a time', (l) => (l.liveCampaigns == null ? 'Unlimited' : String(l.liveCampaigns))],
  ['Platforms per campaign', (l) => (l.platformsPerCampaign >= 6 ? 'All 6' : String(l.platformsPerCampaign))],
  ['Connected stores (API keys)', (l) => String(l.apiKeys)],
  ['Images per campaign', (l) => String(l.imagesPerCampaign)],
  ['Analytics history', (l) => (l.analyticsDays >= 365 ? '1 year' : `${l.analyticsDays} days`)],
  ['Brand rules', (l) => l.brandRules],
];
const PLAN_COMMON = ['An AI engine that writes and runs your ads', 'Zenad AI runs the ads for you, no ad accounts needed', 'Ads on Facebook, Instagram, TikTok, YouTube, Google, Snapchat', 'Shoplinea store traffic in your analytics', 'Crypto-only payments, no card details', 'Your data is never shared'];

async function plansPage() {
  loadingPage('plans');
  const [data, bill] = await Promise.all([api('/billing/plans'), api('/billing')]);
  bill.methods = bill.methods.filter((m) => !m.settingUp);
  const current = data.plans.find((p) => p.id === data.current) || data.plans[0];
  const err = h('div', { class: 'error', role: 'alert' });
  const pickCoin = h('select', { class: 'input select-sm', 'aria-label': 'Pay with' }, bill.methods.map((m) => h('option', { value: m.id }, `${m.coin} · ${m.network}`)));

  const buy = async (plan, via, btn) => {
    err.replaceChildren();
    btn.disabled = true;
    try {
      const r = await api('/billing/plan', { method: 'POST', body: { plan: plan.id, pay: via } });
      if (r.activated) { await refreshMe(); toast(`${plan.name} plan is active for 1 year.`, 'ok'); return plansPage(); }
      Object.assign(billingView, { step: 'pay', deposit: r.deposit, keep: true });
      location.hash = '#/billing';
    } catch (x) { err.append(icon('info', 16), x.message); btn.disabled = false; }
  };

  const card = (p) => {
    const isCurrent = p.id === current.id;
    const lower = p.rank < current.rank;
    const cryptoBtn = h('button', { class: 'btn btn-block ' + (p.popular ? 'btn-accent' : 'btn-primary') }, icon('wallet', 16), isCurrent ? `Renew · $${p.yearlyUsd}/year` : `Get ${p.name} · $${p.yearlyUsd}/year`);
    cryptoBtn.addEventListener('click', () => (bill.methods.length ? buy(p, pickCoin.value, cryptoBtn) : toast('Crypto payment addresses are being set up. Please contact support.', 'err')));
    const creditBtn = h('button', { class: 'btn btn-ghost btn-block btn-sm' }, `Pay from ad credit (${usd(bill.balanceCents)})`);
    creditBtn.addEventListener('click', () => buy(p, 'credit', creditBtn));
    return h('div', { class: 'card plan' + (p.popular ? ' popular' : '') + (isCurrent ? ' current' : '') },
      p.popular ? h('span', { class: 'plan-badge' }, 'Most popular') : null,
      h('div', { class: 'plan-name' }, h('b', {}, p.name), isCurrent ? h('span', { class: 'pill st-live' }, 'Current') : null),
      h('p', { class: 'muted small' }, p.tagline),
      h('div', { class: 'plan-price' }, p.yearlyUsd ? [h('b', {}, `$${p.monthlyUsd}`), h('span', {}, '/month')] : [h('b', {}, '$0'), h('span', {}, 'forever')]),
      h('small', { class: 'muted block plan-bill' }, p.yearlyUsd ? `Billed yearly: $${p.yearlyUsd} per year` : 'No payment needed'),
      h('div', { class: 'engine lvl-' + p.engine.level },
        h('div', { class: 'engine-top' },
          h('span', { class: 'engine-chip' }, icon('spark', 13), 'AI engine'),
          h('span', { class: 'engine-meter', 'aria-label': `Level ${p.engine.level} of 4` }, [1, 2, 3, 4].map((i) => h('i', { class: i <= p.engine.level ? 'on' : '' })))),
        h('b', { class: 'engine-name' }, p.engine.name),
        h('p', { class: 'engine-sum' }, p.engine.summary),
        h('div', { class: 'engine-stats' },
          h('span', {}, h('b', {}, `${p.engine.runsPerDay}×`), ' a day'),
          h('span', {}, h('b', {}, String(p.engine.adsPerPlatform)), ` ad${p.engine.adsPerPlatform === 1 ? '' : 's'} per platform`))),
      h('ul', { class: 'plan-feats' }, p.features.map((f) => h('li', {}, icon('check', 14), f))),
      h('div', { class: 'plan-cta' },
        p.yearlyUsd === 0 ? h('button', { class: 'btn btn-ghost btn-block', disabled: true }, isCurrent ? 'Your plan' : 'Included')
          : lower ? h('button', { class: 'btn btn-ghost btn-block', disabled: true }, 'Included in your plan')
            : [cryptoBtn, bill.balanceCents >= p.yearlyUsd * 100 ? creditBtn : null]));
  };

  const table = h('div', { class: 'card table-card' },
    h('div', { class: 'table-head' }, h('h3', {}, 'Compare plans')),
    h('table', { class: 'list static compare' },
      h('thead', {}, h('tr', {}, h('th', {}, 'Feature'), data.plans.map((p) => h('th', {}, p.name)))),
      h('tbody', {},
        PLAN_ROWS.map(([label, f]) => h('tr', {}, h('td', {}, label), data.plans.map((p) => { const v = f(p.limits, p); return h('td', {}, v === true ? icon('check', 16) : v === false ? h('span', { class: 'muted' }, '—') : v); }))),
        h('tr', {}, h('td', {}, 'Ad review'), data.plans.map((p) => h('td', {}, ['Standard', 'Priority', 'Faster', 'Top priority'][p.rank]))),
        h('tr', {}, h('td', {}, 'Support chat'), data.plans.map((p) => h('td', {}, ['Standard', 'Standard', 'Priority', 'Top priority'][p.rank]))),
        h('tr', {}, h('td', {}, 'Price'), data.plans.map((p) => h('td', {}, h('b', {}, p.yearlyUsd ? `$${p.yearlyUsd}/year` : 'Free')))))));

  mount(shell('plans',
    h('div', { class: 'page-head' },
      h('div', {}, h('h1', {}, 'Plans'), h('p', {}, current.id === 'free' ? 'You are on the Free plan. Upgrade to run more campaigns on every platform.' : `You are on ${current.name} until ${new Date(data.expiresAt).toLocaleDateString()}.`)),
      bill.methods.length ? h('label', { class: 'row pay-with' }, h('span', { class: 'small muted' }, 'Pay with'), pickCoin) : null),
    h('div', { class: 'note mb-lg' }, icon('info', 16), h('span', {}, h('b', {}, 'Plans are billed yearly. '), 'Ad credit is separate: it pays for the ads themselves, spent through each day at your daily budget.')),
    err,
    h('div', { class: 'plans-grid' }, data.plans.map(card)),
    h('div', { class: 'card card-pad mt engines-explain' },
      h('h3', {}, 'How the AI engines work for you'),
      h('p', { class: 'muted' }, 'Every plan writes your ads and runs them for you. Higher plans use a smarter engine that works on your campaigns more often, so it finds buyers faster and wastes less ad credit.'),
      h('div', { class: 'engine-steps' },
        [['Writes', 'Hooks, scripts, captions and storyboards for each platform. Higher engines write more versions to try.'],
          ['Watches', 'Reads every view, visit and sale, including traffic from your connected store.'],
          ['Moves budget', 'Pauses weak ads and pushes the ones that bring customers. Max does this 8 times a day, Lite once.']]
          .map(([t, d], i) => h('div', {}, h('span', { class: 'step-n' }, String(i + 1)), h('b', {}, t), h('p', { class: 'small muted' }, d))))),
    h('div', { class: 'card card-pad mt' }, h('h3', { class: 'mb' }, 'Every plan includes'), h('ul', { class: 'plan-feats two' }, PLAN_COMMON.map((f) => h('li', {}, icon('check', 14), f)))),
    h('div', { class: 'mt' }, table)));
}

/* ============================================================ AD CREDIT */
const usd = (cents) => money((cents || 0) / 100, 2);
const DEPOSIT_STATUS = { awaiting_payment: 'Waiting for payment', submitted: 'Checking payment', confirmed: 'Credited', rejected: 'Rejected', cancelled: 'Cancelled', expired: 'Expired' };
const DEPOSIT_CLASS = { awaiting_payment: 'pending', submitted: 'ready_to_launch', confirmed: 'approved', rejected: 'rejected', cancelled: 'paused', expired: 'paused' };
const depPill = (s) => h('span', { class: 'pill st-' + DEPOSIT_CLASS[s] }, DEPOSIT_STATUS[s] || s);
const shortHash = (t) => (t && t.length > 18 ? t.slice(0, 10) + '…' + t.slice(-6) : t || '');
const coinOf = (method) => (method.startsWith('usdt') ? 'usdt' : method.startsWith('usdc') ? 'usdc' : method);

function coinLogo(logo, size = 28, label = '') {
  const box = h('span', { class: 'plogo coin-' + logo, 'aria-hidden': 'true' });
  box.style.width = size + 'px'; box.style.height = size + 'px'; box.style.fontSize = Math.round(size * ((label || logo).length > 3 ? 0.24 : 0.32)) + 'px';
  const img = h('img', { src: `/logos/${logo}.svg`, alt: '' });
  img.addEventListener('error', () => box.replaceChildren(h('span', { class: 'mono' }, label || logo.toUpperCase())));
  img.addEventListener('load', () => box.classList.add('has-logo'));
  box.append(img);
  return box;
}

function qrImage(text, px = 200) {
  try {
    const qr = qrcode(0, 'M'); qr.addData(text); qr.make();
    const cell = Math.max(2, Math.floor(px / (qr.getModuleCount() + 8)));
    return h('img', { class: 'qr', src: qr.createDataURL(cell, cell * 4), alt: 'QR code of your deposit address' });
  } catch { return null; }
}

// One timer for the live countdown / status polling; cleared on every page change.
let payTimer = null;
const stopPayTimer = () => { if (payTimer) { clearInterval(payTimer); payTimer = null; } };

function payStepper(active) {
  const steps = ['Amount & coin', 'Send payment', 'Confirming', 'Credited'];
  return h('ol', { class: 'stepper' }, steps.map((t, i) => h('li', { class: i < active ? 'done' : i === active ? 'on' : '' },
    h('span', { class: 'sn' }, i < active ? icon('check', 12) : String(i + 1)), h('span', { class: 'st' }, t))));
}

const billingView = { step: 'home', amount: 100, method: null, deposit: null };
async function refreshMe() { try { ({ user: me } = await api('/auth/me')); } catch { /* keep old */ } }

async function billingPage(preset, fresh) {
  stopPayTimer();
  if (preset && Number(preset) > 0) { billingView.step = 'buy'; billingView.amount = Math.max(Math.ceil(Number(preset)), 1); }
  else if (fresh) { billingView.step = 'home'; billingView.deposit = null; }
  loadingPage('billing');
  const data = await api('/billing');
  // Coins without a real wallet address yet are listed as "being set up" and cannot be chosen.
  const settingUp = data.methods.filter((m) => m.settingUp);
  data.methods = data.methods.filter((m) => !m.settingUp);
  me.creditCents = data.balanceCents;
  if (!(billingView.amount >= data.minUsd)) billingView.amount = data.minUsd;
  const rerender = () => billingPage().catch((x) => toast(x.message, 'err'));
  const go = (step, extra = {}) => { Object.assign(billingView, { step }, extra); rerender(); };
  const methodById = Object.fromEntries(data.methods.map((m) => [m.id, m]));

  let main;
  /* ----------------------------------------- step 1: amount and coin */
  if (billingView.step === 'buy') {
    if (!data.methods.length) {
      main = h('div', { class: 'card card-pad flow-card' }, payStepper(0), h('h2', {}, 'Buy ad credit'),
        h('div', { class: 'note warn' }, icon('info', 16), h('span', {}, 'Crypto payment addresses are being set up. Please check back soon.')),
        h('div', { class: 'flow-actions' }, h('button', { class: 'btn btn-ghost', onclick: () => go('home') }, icon('back', 16), 'Back')));
    } else {
      if (!methodById[billingView.method]) billingView.method = data.methods[0].id;
      const err = h('div', { class: 'error', role: 'alert' });
      const amountIn = h('input', { class: 'amount-input', id: 'credit-amount', type: 'number', inputmode: 'decimal', min: data.minUsd, step: 1, 'aria-label': 'Amount in US dollars' });
      amountIn.value = billingView.amount;
      const summary = h('div', { class: 'sum-card' });
      const paintSummary = () => {
        const m = methodById[billingView.method]; const a = billingView.amount || 0;
        summary.replaceChildren(
          h('div', { class: 'sum-row' }, h('span', {}, 'You pay'), h('b', {}, m.stable ? `${a.toLocaleString()} ${m.coin}` : `${m.coin} worth ${money(a)}`)),
          h('div', { class: 'sum-row' }, h('span', {}, 'Network'), h('b', {}, m.network)),
          h('div', { class: 'sum-row total' }, h('span', {}, 'Ad credit you get'), h('b', {}, m.stable ? money(a, 2) : '≈ ' + money(a, 2))));
      };
      amountIn.addEventListener('input', () => { billingView.amount = Number(amountIn.value); paintPresets(); paintSummary(); });
      const presets = h('div', { class: 'chips amount-chips' });
      const paintPresets = () => presets.replaceChildren(...[50, 100, 250, 500, 1000].filter((v) => v >= data.minUsd).map((v) => h('button', {
        type: 'button', class: 'chip' + (billingView.amount === v ? ' on' : ''), onclick: () => { billingView.amount = v; amountIn.value = v; paintPresets(); paintSummary(); },
      }, '$' + v.toLocaleString())));
      const coins = h('div', { class: 'coin-list' });
      const paintCoins = () => coins.replaceChildren(...data.methods.map((m) => h('button', {
        type: 'button', class: 'coin-opt' + (billingView.method === m.id ? ' on' : ''), 'aria-pressed': String(billingView.method === m.id),
        onclick: () => { billingView.method = m.id; paintCoins(); paintSummary(); },
      }, coinLogo(m.logo, 34, m.coin), h('span', { class: 'co-t' }, h('b', {}, m.coin), h('small', {}, m.network)), h('span', { class: 'co-check' }, icon('check', 14)))));
      paintPresets(); paintCoins(); paintSummary();
      const create = h('button', { class: 'btn btn-accent btn-lg', type: 'button' }, 'Continue to payment', icon('arrow', 16));
      create.addEventListener('click', async () => {
        err.replaceChildren();
        if (!(billingView.amount >= data.minUsd)) { err.append(icon('info', 16), `The smallest purchase is $${data.minUsd}.`); return; }
        create.disabled = true;
        try { const r = await api('/billing/deposits', { method: 'POST', body: { amountUsd: billingView.amount, method: billingView.method } }); go('pay', { deposit: r.deposit }); }
        catch (x) { err.append(icon('info', 16), x.message); create.disabled = false; }
      });
      main = h('div', { class: 'card flow-card' }, payStepper(0),
        h('div', { class: 'flow-body' },
          h('div', { class: 'flow-col' },
            h('label', { class: 'label', for: 'credit-amount' }, 'How much ad credit?'),
            h('div', { class: 'amount-box' }, h('span', {}, '$'), amountIn),
            presets, h('span', { class: 'hint' }, `Minimum $${data.minUsd}.`),
            h('span', { class: 'label mt' }, 'Pay with'), coins),
          h('div', { class: 'flow-col side' }, h('span', { class: 'label' }, 'Summary'), summary,
            h('div', { class: 'note small' }, icon('key', 16), h('span', {}, 'You will pay to your own personal address, linked to your account.')), helpCryptoNote())),
        err,
        h('div', { class: 'flow-actions sticky' }, h('button', { class: 'btn btn-ghost', onclick: () => go('home') }, icon('back', 16), 'Back'), create));
    }
  /* ----------------------------------------- step 2-4: pay, confirming, credited */
  } else if (billingView.step === 'pay' && billingView.deposit) {
    const d = data.deposits.find((x) => x.id === billingView.deposit.id) || billingView.deposit;
    const amountLine = d.stable ? `${(d.amountCents / 100).toLocaleString(undefined, { maximumFractionDigits: 2 })} ${d.coin}` : `${d.coin} worth ${usd(d.amountCents)}`;
    if (d.status === 'awaiting_payment') {
      const err = h('div', { class: 'error', role: 'alert' });
      const countdown = h('b', { class: 'mono' });
      const tick = () => {
        const ms = new Date(d.expiresAt) - Date.now();
        if (ms <= 0) { countdown.textContent = 'expired'; stopPayTimer(); return; }
        const hrs = Math.floor(ms / 3600e3), min = Math.floor((ms % 3600e3) / 60e3), s = Math.floor((ms % 60e3) / 1e3);
        countdown.textContent = `${hrs}h ${String(min).padStart(2, '0')}m ${String(s).padStart(2, '0')}s`;
      };
      tick(); payTimer = setInterval(tick, 1000);
      const txIn = h('input', { class: 'input mono', id: 'tx-hash', placeholder: /TRON|Bitcoin/.test(d.network) ? '64-character transaction ID' : d.network === 'Solana' ? 'Transaction signature' : '0x… transaction hash', autocomplete: 'off', spellcheck: 'false', autocapitalize: 'off' });
      const submit = h('button', { class: 'btn btn-accent btn-lg', type: 'button' }, icon('check', 16), 'I have paid');
      submit.addEventListener('click', async () => {
        err.replaceChildren();
        if (!txIn.value.trim()) { err.append(icon('info', 16), 'Paste the transaction ID from your wallet first.'); txIn.focus(); return; }
        submit.disabled = true;
        try { const r = await api(`/billing/deposits/${d.id}/submit`, { method: 'POST', body: { txHash: txIn.value.trim() } }); toast('Payment submitted. We are confirming it.', 'ok'); go('pay', { deposit: r.deposit }); }
        catch (x) { err.append(icon('info', 16), x.message); submit.disabled = false; }
      });
      const notReady = /^TEST-/i.test(d.address); // placeholder from before real addresses were added
      main = h('div', { class: 'card flow-card' }, payStepper(1),
        h('div', { class: 'pay-head' },
          h('div', {}, h('small', { class: 'muted' }, 'Send exactly'), h('div', { class: 'pay-amount' }, amountLine)),
          h('div', { class: 'pay-meta' }, h('span', { class: 'chip-net' }, coinLogo(coinOf(d.method), 20, d.coin), d.network), h('small', { class: 'muted' }, 'Expires in ', countdown))),
        notReady ? h('div', { class: 'error' }, icon('info', 16), 'This payment address is still being set up. Please cancel this payment and contact support.') : null,
        h('div', { class: 'pay-body' },
          h('div', { class: 'pay-qr' }, qrImage(d.address), h('small', { class: 'muted' }, 'Scan with your wallet app')),
          h('div', { class: 'pay-addr' },
            h('div', { class: 'row between' }, h('span', { class: 'label' }, 'Your personal deposit address'), h('span', { class: 'pill st-approved' }, icon('lock', 12), 'Linked to you')),
            h('code', { class: 'addr big-addr' }, d.address),
            h('div', { class: 'row' }, copyBtn(d.address, 'Copy address', 'btn-primary'), d.stable ? copyBtn(String(d.amountCents / 100), 'Copy amount') : null),
            h('p', { class: 'small muted' }, 'This address was created for your account when you signed up. Only send to the address shown here in your own account: payments to it are credited to you.'))),
        h('div', { class: 'note warn' }, icon('info', 16), h('span', {}, h('b', {}, `Send only ${d.coin} on ${d.network}. `), 'Another coin or network can lose the funds.')),
        h('div', { class: 'field mt' }, h('label', { for: 'tx-hash' }, 'After paying, paste the transaction ID'), txIn, h('span', { class: 'hint' }, 'Find it in your wallet or exchange under the transaction details.')),
        err,
        h('div', { class: 'flow-actions sticky' },
          h('div', { class: 'row' }, h('button', { class: 'btn btn-ghost', onclick: () => go('home', { deposit: null }) }, icon('back', 16), 'Back'),
            h('button', { class: 'btn btn-quiet hide-xs', onclick: async () => { try { await api(`/billing/deposits/${d.id}/cancel`, { method: 'POST' }); toast('Payment request cancelled.', 'ok'); go('home', { deposit: null }); } catch (x) { toast(x.message, 'err'); } } }, 'Cancel')),
          submit));
    } else {
      const stepIdx = d.status === 'confirmed' ? 3 : d.status === 'submitted' ? 2 : 1;
      const timeline = h('ol', { class: 'tl' },
        h('li', { class: 'done' }, h('span', { class: 'tl-dot' }, icon('check', 12)), h('div', {}, h('b', {}, 'Payment request created'), h('small', {}, new Date(d.createdAt).toLocaleString()))),
        h('li', { class: d.txHash ? 'done' : '' }, h('span', { class: 'tl-dot' }, d.txHash ? icon('check', 12) : ''), h('div', {}, h('b', {}, 'Transaction submitted'), h('small', { class: 'mono' }, d.txHash ? shortHash(d.txHash) : '—'))),
        h('li', { class: d.status === 'submitted' ? 'on' : d.status === 'confirmed' ? 'done' : d.status === 'rejected' ? 'bad' : '' }, h('span', { class: 'tl-dot' }, d.status === 'confirmed' ? icon('check', 12) : d.status === 'rejected' ? icon('x', 12) : ''), h('div', {}, h('b', {}, d.status === 'rejected' ? 'Payment not confirmed' : 'Confirming on the blockchain'), h('small', {}, d.status === 'rejected' ? (d.rejectReason || 'We could not find this payment.') : d.status === 'submitted' ? 'Usually a few minutes. This page updates by itself.' : 'Confirmed'))),
        h('li', { class: d.status === 'confirmed' ? 'done' : '' }, h('span', { class: 'tl-dot' }, d.status === 'confirmed' ? icon('check', 12) : ''), h('div', {}, h('b', {}, d.purpose === 'plan' ? 'Plan activated' : 'Credit added'), h('small', {}, d.status === 'confirmed' ? (d.purpose === 'plan' ? `${(d.plan || '').replace(/^./, (x) => x.toUpperCase())} plan active for 1 year` : `${usd(d.creditedCents)} added to your balance`) : '—'))));
      main = h('div', { class: 'card flow-card' }, payStepper(stepIdx),
        h('div', { class: 'done-head' },
          h('div', { class: 'setup-icon ' + (d.status === 'confirmed' ? 'ok' : d.status === 'rejected' ? 'bad' : '') }, icon(d.status === 'confirmed' ? 'check' : d.status === 'submitted' ? 'refresh' : 'info', 28)),
          h('h2', {}, d.status === 'submitted' ? 'Confirming your payment' : d.status === 'confirmed' ? (d.purpose === 'plan' ? 'Plan activated' : 'Credit added') : DEPOSIT_STATUS[d.status]),
          h('p', { class: 'muted' }, `${amountLine} · ${d.network} · ${d.reference}`)),
        timeline,
        d.status !== 'confirmed' ? h('p', { class: 'small muted center-text' }, 'Taking too long? ', h('a', { class: 'link-btn', href: '#/support/payment' }, 'Contact support')) : null,
        h('div', { class: 'flow-actions' }, h('button', { class: 'btn btn-ghost', onclick: () => go('home', { deposit: null }) }, icon('back', 16), 'Ad credit'),
          d.status === 'confirmed' ? h('a', { class: 'btn btn-accent', href: '#/dashboard' }, 'Go to campaigns', icon('arrow', 16)) : null));
      if (d.status === 'submitted') {
        // Check every 20 seconds and refresh when the payment is confirmed or rejected.
        payTimer = setInterval(async () => {
          try { const fresh = await api('/billing'); const nd = fresh.deposits.find((x) => x.id === d.id); if (nd && nd.status !== 'submitted') { stopPayTimer(); billingView.deposit = nd; rerender(); } } catch { /* try again next time */ }
        }, 20000);
      }
    }
  /* ----------------------------------------- home */
  } else {
    billingView.step = 'home';
    const open = data.deposits.filter((d) => d.status === 'awaiting_payment' || d.status === 'submitted');
    main = [
      h('div', { class: 'balance-card' },
        h('div', {}, h('small', {}, 'Ad credit balance'), h('div', { class: 'bal' }, usd(data.balanceCents)), h('p', {}, 'Ad spend is taken from this balance as your ads run. Campaigns pause when it reaches $0.')),
        h('button', { class: 'btn btn-accent btn-lg', onclick: () => go('buy') }, icon('plus', 18), 'Buy ad credit')),
      open.length ? h('div', { class: 'card card-pad' }, h('h3', { class: 'mb' }, 'Open payments'),
        h('div', { class: 'stack' }, open.map((d) => h('button', { class: 'open-dep', onclick: () => go('pay', { deposit: d }) },
          coinLogo(coinOf(d.method), 30, d.coin),
          h('span', { class: 'od-t' }, h('b', {}, `${usd(d.amountCents)} · ${d.coin}${d.purpose === 'plan' ? ' · plan' : ''}`), h('small', {}, `${d.network} · ${d.reference}`)),
          depPill(d.status), icon('arrow', 16))))) : null,
      data.methods.length || settingUp.length ? h('div', { class: 'card card-pad' },
        h('div', { class: 'row between mb' }, h('h3', {}, 'Your deposit addresses'), h('span', { class: 'pill st-approved' }, icon('lock', 12), 'Linked to your account')),
        h('p', { class: 'small muted mb' }, 'These addresses were created for your account when you signed up. Only send to the addresses shown here, in your own account.'),
        h('div', { class: 'addr-list' }, data.methods.map((m) => h('div', { class: 'addr-item' },
          coinLogo(m.logo, 30, m.coin),
          h('div', { class: 'ai-t' }, h('b', {}, `${m.coin} · ${m.network}`), h('code', { class: 'addr' }, m.address)),
          copyBtn(m.address, 'Copy'))),
          settingUp.map((m) => h('div', { class: 'addr-item' }, coinLogo(m.logo, 30, m.coin),
            h('div', { class: 'ai-t' }, h('b', {}, `${m.coin} · ${m.network}`), h('small', { class: 'muted' }, 'Being set up. Contact support to pay with this coin.')))))) : null,
      h('div', { class: 'card card-pad' }, h('h3', { class: 'mb' }, 'Where to buy crypto'), h('p', { class: 'small muted mb' }, 'Buy USDT, USDC, BTC or ETH on one of these, then send it to your address above.'), providersGrid(), providersNote(), helpCryptoNote()),
      h('div', { class: 'card card-pad' }, h('h3', { class: 'mb' }, 'Why we use crypto only'), whyGrid()),
      h('div', { class: 'two-col-eq' },
        h('div', { class: 'card table-card' }, h('div', { class: 'table-head' }, h('h3', {}, 'Payments')),
          data.deposits.length ? h('table', { class: 'list static' }, h('thead', {}, h('tr', {}, h('th', {}, 'Date'), h('th', {}, 'Amount'), h('th', {}, 'Paid with'), h('th', {}, 'Status'))),
            h('tbody', {}, data.deposits.map((d) => h('tr', {}, h('td', {}, new Date(d.createdAt).toLocaleDateString()), h('td', {}, usd(d.status === 'confirmed' ? d.creditedCents : d.amountCents)), h('td', {}, `${d.coin} · ${d.network}`), h('td', {}, depPill(d.status))))))
            : h('div', { class: 'card-pad' }, h('p', { class: 'muted small' }, 'No payments yet.'))),
        h('div', { class: 'card table-card' }, h('div', { class: 'table-head' }, h('h3', {}, 'Credit history')),
          data.transactions.length ? h('table', { class: 'list static' }, h('thead', {}, h('tr', {}, h('th', {}, 'Date'), h('th', {}, 'Details'), h('th', {}, 'Amount'), h('th', {}, 'Balance'))),
            h('tbody', {}, data.transactions.map((t) => h('tr', {}, h('td', {}, new Date(t.at).toLocaleDateString()), h('td', {}, t.note || t.type), h('td', { class: t.amountCents >= 0 ? 'pos' : 'neg' }, (t.amountCents >= 0 ? '+' : '−') + usd(Math.abs(t.amountCents))), h('td', {}, usd(t.balanceAfterCents))))))
            : h('div', { class: 'card-pad' }, h('p', { class: 'muted small' }, 'Credit you buy and ad spend appear here.')))),
    ];
  }
  mount(shell('billing',
    h('div', { class: 'page-head' }, h('div', {}, h('h1', {}, 'Ad credit'), h('p', {}, 'Pay privately with crypto. Your ads are paid from this balance.'))),
    billingView.step === 'home' ? h('div', { class: 'note mb-lg' }, icon('lock', 16), h('span', {}, h('b', {}, 'Crypto only, for your privacy. '), 'We never ask for card or bank details, and no payment company sees your data.')) : null,
    main));
  if (billingView.step === 'pay' && billingView.deposit && payTimer === null) { /* no timer needed */ }
}

/* ------------------------------------------------------------------ admin */
const adminView = { status: 'submitted' };

/* ============================================================ PUBLIC PAGES */
const PROVIDERS = [
  { id: 'paybis', name: 'Paybis', url: 'https://paybis.com', tag: 'Card or bank', desc: 'Buy USDT, USDC, BTC or ETH with a card or bank transfer and send it to your address.' },
  { id: 'cashapp', name: 'Cash App', url: 'https://cash.app', tag: 'Bitcoin only', desc: 'Buy Bitcoin in the Cash App and send it to your BTC address.' },
  { id: 'trustwallet', name: 'Trust Wallet', url: 'https://trustwallet.com', tag: 'Wallet app', desc: 'A self-custody wallet app. Buy, hold and send USDT, USDC, BTC and ETH.' },
  { id: 'transak', name: 'Transak', url: 'https://transak.com', tag: 'Local payments', desc: 'Buy crypto with local payment methods and send it to your address.' },
  { id: 'bybit', name: 'Bybit', url: 'https://www.bybit.com', tag: 'Exchange', desc: 'Buy USDT on the exchange, then withdraw it to your address.' },
  { id: 'binance', name: 'Binance', url: 'https://www.binance.com', tag: 'Exchange', desc: 'Buy USDT, BTC or ETH on the exchange, then withdraw it to your address.' },
];
function provLogo(p, size = 40) {
  const box = h('span', { class: 'prov-logo', 'aria-hidden': 'true' });
  box.style.width = size + 'px'; box.style.height = size + 'px';
  const img = h('img', { src: `/logos/${p.id}.svg`, alt: '' });
  img.addEventListener('error', () => box.replaceChildren(h('span', { class: 'prov-mono' }, p.name)));
  box.append(img);
  return box;
}
const providersGrid = () => h('div', { class: 'prov-grid' }, PROVIDERS.map((p) => h('a', { class: 'card prov', href: p.url, target: '_blank', rel: 'noopener noreferrer' },
  h('div', { class: 'prov-top' }, provLogo(p), h('span', { class: 'pill plain' }, p.tag)),
  h('b', {}, p.name), h('p', {}, p.desc), h('span', { class: 'prov-link' }, 'Visit ' + p.url.replace(/^https:\/\/(www\.)?/, ''), ' ↗'))));
const providersNote = () => h('p', { class: 'hint center-text' }, 'Zenad AI is not affiliated with these services. Check their fees and whether they are available in your country.');

const WHY = [
  ['lock', 'Your data stays yours', 'No card numbers, bank details or billing addresses. Nothing for us to leak, sell or share.'],
  ['eye', 'No payment middlemen', 'No card processors or payment companies sit between you and us, so none of them see what you buy.'],
  ['bolt', 'Fast and global', 'Stablecoins like USDT and USDC move in minutes and work the same in every country.'],
  ['wallet', 'Stable value', 'Pay with USDT or USDC and 1 coin is credited as $1. No currency conversion surprises.'],
];
const whyGrid = () => h('div', { class: 'why-grid' }, WHY.map(([ic, t, d]) => h('div', { class: 'why' }, h('span', { class: 'why-ic' }, icon(ic, 20)), h('b', {}, t), h('p', {}, d))));

const PAY_STEPS = [
  ['key', 'Your own address', 'When you sign up, your account gets its own deposit address for each coin. It is linked to you only.'],
  ['wallet', 'Choose an amount', 'Pick how much ad credit you want and the coin you will pay with.'],
  ['copy', 'Send to your address', 'Send the exact amount to your personal address shown in your account, then paste the transaction ID.'],
  ['check', 'Credit is added', 'Once the payment is confirmed on the blockchain, the credit appears in your balance.'],
];
const payStepsList = () => h('ol', { class: 'pay-steps' }, PAY_STEPS.map(([ic, t, d], i) => h('li', {}, h('span', { class: 'ps-n' }, String(i + 1)), h('div', {}, h('b', {}, t), h('p', {}, d)))));

function siteFooter() {
  const col = (title, links) => h('div', { class: 'f-col' }, h('b', {}, title), links.map(([href, label]) => h('a', { href }, label)));
  return h('footer', { class: 'site-footer' }, h('div', { class: 'container' },
    h('div', { class: 'f-top' },
      h('div', { class: 'f-brand' }, brandMark(), h('p', {}, 'AI that writes, launches and improves your video ads. Paid privately with crypto.')),
      col('Product', [['#/how', 'How it works'], ['#/features', 'Features'], ['#/pricing', 'Pricing'], ['#/payments', 'Payments']]),
      col('Company', [['#/about', 'About'], ['#/faq', 'FAQ'], [me ? '#/dashboard' : '#/signup', me ? 'Dashboard' : 'Get started']]),
      col('Legal', [['#/privacy', 'Privacy policy'], ['#/terms', 'Terms of service'], ['#/cookies', 'Cookie policy']])),
    h('div', { class: 'f-bottom' }, h('span', {}, '© ' + new Date().getFullYear() + ' Zenad AI. All rights reserved.'), h('span', {}, 'We never sell or share your personal data.'))));
}

function publicPage(eyebrow, title, lead, ...body) {
  mount(siteNav(), h('main', { class: 'doc' }, h('div', { class: 'container doc-wrap' },
    h('header', { class: 'doc-head' }, h('div', { class: 'eyebrow' }, eyebrow), h('h1', {}, title), lead ? h('p', { class: 'doc-lead' }, lead) : null),
    body)), siteFooter());
}
const LEGAL_DATE = 'November 25, 2026';
const sec = (title, ...paras) => h('section', { class: 'doc-sec' }, h('h2', {}, title), paras.map((p) => (typeof p === 'string' ? h('p', {}, p) : p)));
const ul = (...items) => h('ul', {}, items.map((i) => h('li', {}, i)));

function aboutPage() {
  publicPage('About', 'Advertising that runs itself, privately.', 'Zenad AI helps businesses get customers from video ads without hiring an agency, learning ad tools, or giving up their data.',
    h('div', { class: 'about-grid' },
      h('div', { class: 'card card-pad' }, h('span', { class: 'why-ic' }, icon('spark', 20)), h('h3', {}, 'What we do'), h('p', {}, 'You tell us what you sell. Zenad AI writes scroll-stopping hooks, scripts and storyboards, runs your approved ads on Facebook, Instagram, TikTok, YouTube, Google and Snapchat, and keeps improving them every hour.')),
      h('div', { class: 'card card-pad' }, h('span', { class: 'why-ic' }, icon('lock', 20)), h('h3', {}, 'Privacy first'), h('p', {}, 'We collect only what we need to run your account: your email, your business details and the ads you create. We never sell or share your personal data, and you pay with crypto, so we never see card or bank details.')),
      h('div', { class: 'card card-pad' }, h('span', { class: 'why-ic' }, icon('check', 20)), h('h3', {}, 'You stay in control')
        , h('p', {}, 'Nothing runs until you approve it. You set the budget, choose the platforms, and can pause any campaign at any time.'))),
    sec('Our principles', ul('Simple enough for any business owner.', 'Honest numbers: your analytics show real delivery, never made-up results.', 'Your data is yours: no selling, no sharing, no tracking cookies.', 'Built for every device, from a phone to a desktop.')),
    h('div', { class: 'cta-band sm' }, h('h2', {}, 'Ready to try it?'), h('p', {}, 'Create your first campaign in about two minutes.'), h('a', { class: 'btn btn-accent btn-lg', href: me ? '#/new' : '#/signup' }, 'Get started', icon('arrow', 18))));
}

function paymentsPage() {
  publicPage('Payments', 'Pay privately with crypto.', 'Zenad AI accepts crypto only, so we never collect card or bank details and no payment company sees your data.',
    sec('Why crypto?'), whyGrid(),
    sec('How paying works'), payStepsList(),
    h('div', { class: 'note' }, icon('key', 16), h('span', {}, h('b', {}, 'Your address is tied to your account. '), 'Only send to the deposit address shown in your own Zenad AI account. Payments to it are matched to you automatically.')),
    sec('Coins we accept', h('div', { class: 'coin-row' }, [['usdt', 'USDT', 'TRC20, ERC20, BEP20'], ['usdc', 'USDC', 'ERC20, Solana'], ['btc', 'Bitcoin', 'BTC'], ['eth', 'Ethereum', 'ETH']].map(([l, n, s]) => h('div', { class: 'coin-chip' }, coinLogo(l, 30, n), h('div', {}, h('b', {}, n), h('small', {}, s)))))),
    sec('Where to buy crypto', 'New to crypto? These services let you buy it and send it to your Zenad AI address.'), providersGrid(), providersNote(), helpCryptoNote());
}

function privacyPage() {
  publicPage('Legal', 'Privacy policy', `Last updated ${LEGAL_DATE}. In short: we collect very little, we never sell or share your personal data, and we use no tracking.`,
    sec('What we collect', ul('Account: your email address, your name if you give it, and a securely hashed password.', 'Business details you enter for campaigns: business name, description, website, country, tone and rules.', 'Images you upload for your ads, and the ads you create.', 'Ad credit records: amounts, the coin and network used, and the transaction IDs you submit.', 'API keys you create, stored hashed and encrypted.')),
    sec('What we do not collect', ul('No card numbers, bank details or billing addresses: payments are crypto only.', 'No tracking or advertising cookies, and no third-party analytics scripts.', 'No contacts, location or device fingerprints.')),
    sec('How we use your data', 'Only to run your account: create your ads, run the campaigns you approve, show your analytics, add your ad credit, and keep the service secure.'),
    sec('Sharing', 'We never sell, rent or share your personal data with anyone. The only thing that leaves Zenad AI is the ad content you approve, which we publish on the advertising platforms you choose. Your email, account details and payment records are never shared with those platforms or anyone else.'),
    sec('Security', 'Passwords are hashed, API keys are hashed and encrypted, sessions use secure cookies, and all AI processing happens on our servers. We use your IP address briefly to block abuse (rate limiting) and do not store it.'),
    sec('Keeping and deleting data', 'We keep your data while your account is open. You can ask us to delete your account and its data at any time. Blockchain transactions are public by nature and cannot be deleted by anyone.'),
    sec('Your rights', 'You can ask to see, correct, export or delete your data. Contact us from the email address on your account.'),
    sec('Changes', 'If we change this policy, we will update the date above and tell you in the app.'));
}

function termsPage() {
  publicPage('Legal', 'Terms of service', `Last updated ${LEGAL_DATE}. Please read these terms before using Zenad AI.`,
    sec('Your account', 'You must give a working email address and keep your password and API keys safe. You are responsible for activity on your account.'),
    sec('Your ads', 'You are responsible for what you advertise. Ads must be legal and follow the rules of each advertising platform. Zenad AI may refuse, pause or remove ads that break these rules, and our automatic checks flag risky claims before launch. Nothing runs until you approve it.'),
    sec('Ad credit and payments', ul('Ad credit is bought with crypto only, sent to the personal deposit address shown in your account.', 'Only send the coin and network shown. Payments sent to another address, with another coin, or on another network may be lost and cannot be recovered by us.', 'Credit is added after the payment is confirmed on the blockchain. For USDT and USDC, 1 coin is credited as 1 US dollar. For BTC and ETH, you are credited the US dollar value received at confirmation.', 'Ad spend is taken from your credit as your ads run. Campaigns pause automatically when your credit runs out.')),
    sec('Results', 'Advertising results depend on many factors outside our control. We do not guarantee any number of sales, leads, clicks or views.'),
    sec('Acceptable use', 'Do not misuse the service, try to break or reverse-engineer it, overload it, or use it for anything illegal or harmful.'),
    sec('Ending your account', 'You can stop using Zenad AI at any time. We may suspend accounts that break these terms.'),
    sec('Liability', 'Zenad AI is provided as is. To the extent the law allows, we are not liable for indirect losses or for losses caused by advertising platforms, blockchains or wallets we do not control.'),
    sec('Changes', 'We may update these terms. We will change the date above and tell you in the app.'));
}

function cookiesPage() {
  publicPage('Legal', 'Cookie policy', `Last updated ${LEGAL_DATE}. We use one essential cookie and nothing else.`,
    h('div', { class: 'card table-card' }, h('table', { class: 'list static' },
      h('thead', {}, h('tr', {}, h('th', {}, 'Cookie'), h('th', {}, 'Purpose'), h('th', {}, 'Lasts'))),
      h('tbody', {}, h('tr', {}, h('td', {}, h('code', { class: 'mono' }, 'zenad_session')), h('td', {}, 'Keeps you logged in. Secure and not readable by scripts.'), h('td', {}, '7 days, or until you log out'))))),
    sec('No tracking', 'We do not use advertising cookies, analytics cookies, tracking pixels or third-party scripts. Because we only use a cookie that is strictly necessary for logging in, there is no cookie banner to accept.'),
    sec('Controlling cookies', 'You can delete cookies in your browser settings at any time. If you delete the session cookie, you will simply be logged out.'));
}

/* ------------------------------------------------------------ table cards */
// On phones, CSS turns table rows into cards; each cell shows its column name.
function labelTables(root) {
  root.querySelectorAll('table.list').forEach((t) => {
    const heads = [...t.querySelectorAll('thead th')].map((th) => th.textContent.trim());
    t.querySelectorAll('tbody tr').forEach((tr) => [...tr.children].forEach((td, i) => { if (heads[i]) td.setAttribute('data-label', heads[i]); }));
  });
}

/* ============================================================ SUPPORT CHAT */
const startPoll = (fn, ms) => { stopPayTimer(); payTimer = setInterval(fn, ms); };
const timeOf = (d) => new Date(d).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

function chatView({ messages, mineFrom, onSend, placeholder = 'Write a message…', suggestions = [], prefill = '', welcome }) {
  const list = h('div', { class: 'chat-list', role: 'log', 'aria-live': 'polite' });
  const paint = (msgs) => {
    const atBottom = list.scrollHeight - list.scrollTop - list.clientHeight < 80;
    list.replaceChildren(...[
      welcome ? h('div', { class: 'bubble theirs' }, h('p', {}, welcome), h('small', {}, 'Zenad support')) : null,
      ...msgs.map((m) => h('div', { class: 'bubble ' + (m.from === mineFrom ? 'mine' : 'theirs') }, h('p', {}, m.text), h('small', {}, (m.from === 'admin' ? 'Zenad support · ' : '') + timeOf(m.at))))].filter(Boolean));
    if (atBottom || !paint.done) list.scrollTop = list.scrollHeight;
    paint.done = true;
  };
  const input = h('textarea', { class: 'chat-input', rows: 1, placeholder, maxlength: 2000, 'aria-label': 'Message' });
  input.value = prefill;
  const send = h('button', { class: 'btn btn-accent chat-send', type: 'submit', 'aria-label': 'Send' }, icon('arrow', 18));
  const grow = () => { input.style.height = 'auto'; input.style.height = Math.min(input.scrollHeight, 140) + 'px'; };
  input.addEventListener('input', grow);
  const form = h('form', { class: 'chat-compose', onsubmit: async (e) => {
    e.preventDefault();
    const text = input.value.trim(); if (!text) return;
    send.disabled = true;
    try { const m = await onSend(text); input.value = ''; grow(); messages.push(m); paint(messages); list.scrollTop = list.scrollHeight; }
    catch (x) { toast(x.message, 'err'); }
    send.disabled = false; input.focus();
  } }, input, send);
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !matchMedia('(max-width: 640px)').matches) { e.preventDefault(); form.requestSubmit(); } });
  const sugg = suggestions.length ? h('div', { class: 'chips chat-sugg' }, suggestions.map((t) => h('button', { type: 'button', class: 'chip', onclick: () => { input.value = t; grow(); input.focus(); } }, t))) : null;
  paint(messages);
  return { el: h('div', { class: 'chat' }, list, sugg, form), paint, setMessages: (m) => { messages.splice(0, messages.length, ...m); paint(messages); }, focus: () => input.focus() };
}

const SUPPORT_TOPICS = { crypto: 'Hi, I need help buying crypto to add ad credit.', payment: 'Hi, I sent a payment but my credit has not been added yet.' };
async function supportPage(topic) {
  loadingPage('support');
  const { messages } = await api('/support');
  me.supportUnread = 0;
  const chat = chatView({
    messages, mineFrom: 'user', prefill: messages.length ? '' : (SUPPORT_TOPICS[topic] || ''),
    welcome: 'Hi! How can we help? Ask us anything about buying crypto, payments, ad credit or your campaigns. We usually reply within a few hours.',
    suggestions: messages.length ? [] : ['I don\'t know how to buy crypto', 'I can\'t buy crypto in my country', 'My payment is not showing', 'Question about my campaign'],
    onSend: async (text) => (await api('/support', { method: 'POST', body: { text } })).message,
  });
  mount(shell('support',
    h('div', { class: 'page-head' }, h('div', {}, h('h1', {}, 'Support'), h('p', {}, 'Chat with the Zenad team. We are here to help.'))),
    h('div', { class: 'card chat-card' }, h('div', { class: 'chat-head' }, h('span', { class: 'chat-av' }, brandMarkImg()), h('div', {}, h('b', {}, 'Zenad support'), h('small', { class: 'muted' }, 'Replies here, usually within a few hours'))), chat.el)));
  chat.focus();
  startPoll(async () => { try { const r = await api('/support'); if (r.messages.length !== messages.length) chat.setMessages(r.messages); } catch { /* retry */ } }, 6000);
}
const brandMarkImg = () => h('img', { src: '/brand/zenad-mark.svg', alt: '' });
const helpCryptoNote = () => h('div', { class: 'help-note' }, icon('chat', 18),
  h('div', {}, h('b', {}, 'Don\'t know how to buy crypto, or can\'t buy it?'), h('span', {}, 'Contact support and we will walk you through it.')),
  h('a', { class: 'btn btn-primary btn-sm', href: '#/support/crypto' }, 'Contact support'));

/* ================================================================== ADMIN */
function adminShell(active, ...content) {
  const logout = async () => { await api('/auth/logout', { method: 'POST' }).catch(() => {}); me = null; location.hash = '#/'; };
  const items = [['#/admin', 'grid', 'Overview', 'overview'], ['#/admin/reviews', 'shield', 'Ad reviews', 'reviews'], ['#/admin/traffic', 'chart', 'Traffic', 'traffic'], ['#/admin/users', 'users', 'Users', 'users'], ['#/admin/support', 'chat', 'Support', 'support'], ['#/admin/payments', 'wallet', 'Payments', 'payments'], ['#/admin/coins', 'key', 'Coins', 'coins']];
  const badge = (key) => (key === 'support' && adminCounts.unreadChats ? h('span', { class: 'nbadge' }, adminCounts.unreadChats) : key === 'payments' && (adminCounts.pendingPayments || adminCounts.pendingTransfers) ? h('span', { class: 'nbadge' }, (adminCounts.pendingPayments || 0) + (adminCounts.pendingTransfers || 0)) : key === 'reviews' && adminCounts.pendingReviews ? h('span', { class: 'nbadge' }, adminCounts.pendingReviews) : key === 'traffic' && adminCounts.noTraffic ? h('span', { class: 'nbadge' }, adminCounts.noTraffic) : null);
  return h('div', { class: 'shell admin-shell' },
    h('aside', { class: 'sidebar' },
      h('div', { class: 'admin-brand' }, brandMark(true), h('div', {}, h('b', {}, 'Zenad'), h('small', {}, 'Control center'))),
      h('nav', { class: 'side-nav' }, items.map(([href, ic, label, key]) => h('a', { href, class: active === key ? 'on' : '' }, icon(ic, 18), h('span', {}, label), badge(key)))),
      h('div', { class: 'side-foot' },
        h('a', { class: 'admin-workspace-link', href: '#/dashboard' }, icon('back', 14), 'Back to workspace'),
        h('div', { class: 'admin-me' }, h('span', { class: 'av' }, initial(me.email)), h('div', { class: 'who' }, h('b', {}, me.name || 'Administrator'), h('small', {}, me.email)),
          h('button', { class: 'icon-btn', title: 'Log out', 'aria-label': 'Log out', onclick: logout }, icon('logout', 18))))),
    h('div', { class: 'main' },
      h('header', { class: 'admin-mobile-header' }, h('div', { class: 'row' }, brandMark('mark'), h('span', { class: 'admin-mobile-title' }, 'Admin')), h('div', { class: 'row' }, h('a', { class: 'icon-btn', href: '#/dashboard', 'aria-label': 'My workspace' }, icon('grid', 18)), h('button', { class: 'icon-btn', 'aria-label': 'Log out', onclick: logout }, icon('logout', 18)))),
      adminCounts.practiceOn ? h('a', { class: 'practice-bar', href: '#/admin' }, h('b', {}, 'Practice mode is active'), h('span', {}, 'Manage demo activity')) : null,
      h('main', { class: 'page admin-page' }, content),
      h('nav', { class: 'tabbar admin-tabbar', 'aria-label': 'Admin' }, items.map(([href, ic, label, key]) => h('a', { href, class: active === key ? 'on' : '' }, h('span', { class: 'tab-ic' }, icon(ic, 20), badge(key)), h('span', {}, label.split(' ')[0]))))));
}
const adminCounts = { unreadChats: 0, pendingPayments: 0 };

// Practice mode (server side: src/practice.js). Sends practice orders to the selected campaign's
// connected store. The store labels every one "Practice" and keeps it out of real revenue and payouts.
// The on/off switch lives ONLY on Admin > Overview; this card just sends orders while it is on.
function practiceCard(p, sel) {
  const count = h('input', { class: 'input', type: 'number', min: 1, max: 50, value: 5 });
  const defaultCountries = (sel.countries && sel.countries.length ? sel.countries : [sel.country || '']).filter(Boolean).join(', ');
  const where = h('input', { class: 'input', placeholder: 'Countries, e.g. United States, Canada (optional)', value: defaultCountries });
  const practiceState = h('input', { class: 'input', placeholder: 'State / province', value: sel.state || '' });
  const practiceCity = h('input', { class: 'input', placeholder: 'City', value: sel.city || '' });
  const send = h('button', { class: 'btn btn-primary', disabled: !p.on || !sel }, icon('plus', 15), 'Send practice orders');
  send.addEventListener('click', async () => {
    send.disabled = true;
    try { await api('/admin/practice/orders', { method: 'POST', body: { campaignId: sel.id, orders: Math.min(50, Math.max(1, Math.floor(Number(count.value) || 1))), countries: where.value.split(',').map((x) => x.trim()).filter((x) => x.length > 1), states: practiceState.value.split(',').map((x) => x.trim()).filter(Boolean), cities: practiceCity.value.split(',').map((x) => x.trim()).filter(Boolean) } }); toast('Queued. The store shows them as practice orders within seconds while its dashboard is open.', 'ok'); adminTraffic(); }
    catch (x) { toast(x.message, 'err'); send.disabled = false; }
  });
  return h('div', { class: 'card card-pad mt practice-card' + (p.on ? ' on' : '') },
    h('div', { class: 'row between mb-sm' }, h('h3', {}, 'Practice mode ', h('span', { class: 'pill ' + (p.on ? 'st-live' : 'plain') }, p.on ? 'ON' : 'OFF')), p.on ? h('a', { class: 'btn btn-ghost btn-sm', href: '#/admin' }, 'Switch on Overview') : h('a', { class: 'btn btn-ghost btn-sm', href: '#/admin' }, 'Turn on on Overview')),
    h('p', { class: 'small muted mb' }, p.allowed ? 'Send practice orders to this campaign\'s connected store. They are labelled Practice on the store and never count toward real revenue, balances or payouts.' : 'Only available when Zenad runs in development mode.'),
    p.on ? h('div', { class: 'stack' },
      h('p', { class: 'small' }, h('b', {}, 'Campaign: '), sel ? `${sel.name} · ${sel.email}` : 'pick a campaign above'),
      h('div', { class: 'grid-2' }, h('div', { class: 'field' }, h('label', { class: 'label' }, 'Orders (1–50)'), count), h('div', { class: 'field' }, h('label', { class: 'label' }, 'Countries'), where)),
      h('div', { class: 'grid-2' }, h('div', { class: 'field' }, h('label', { class: 'label' }, 'State / province'), practiceState), h('div', { class: 'field' }, h('label', { class: 'label' }, 'City'), practiceCity)),
      send) : null,
    p.batches.length ? h('table', { class: 'list static mt' }, h('thead', {}, h('tr', {}, h('th', {}, 'Campaign'), h('th', {}, 'Orders'), h('th', {}, 'Countries'), h('th', {}, 'Status'))),
      h('tbody', {}, p.batches.map((b) => h('tr', {}, h('td', {}, b.campaignName), h('td', {}, String(b.orders)), h('td', {}, b.countries.join(', ') || '—'),
        h('td', {}, h('span', { class: 'pill ' + (b.status === 'delivered' ? 'st-live' : 'plain') }, b.status === 'delivered' ? 'On the store' : 'Waiting for the store')))))) : null);
}
const adminLoading = (active) => mount(adminShell(active, h('div', { class: 'loading' }, h('div', { class: 'spinner' }))));
async function refreshAdminCounts() { try { const o = await api('/admin/overview'); Object.assign(adminCounts, o); return o; } catch { return null; } }

async function adminOverview() {
  adminLoading('overview');
  const [o, deps, sup, practice] = await Promise.all([refreshAdminCounts(), api('/admin/deposits?status=submitted'), api('/admin/support'), api('/admin/practice').catch(() => null)]);
  const tile = (ic, k, v, href) => h('a', { class: 'card stat link-tile', href }, h('div', { class: 'k' }, icon(ic, 16), k), h('div', { class: 'v' }, v));

  // Practice mode: the one big switch (admin only). OFF hides everything practice-related from users.
  const practiceToggle = h('button', { class: 'btn btn-lg ' + (practice && practice.on ? 'btn-bad' : 'btn-accent') });
  practiceToggle.textContent = practice && practice.on ? 'Hide Practice Mode' : 'Turn Practice Mode On';
  practiceToggle.addEventListener('click', async () => {
    practiceToggle.disabled = true;
    try { await api('/admin/practice', { method: 'PUT', body: { on: !(practice && practice.on) } }); adminCounts.practiceOn = !(practice && practice.on); adminOverview(); }
    catch (x) { toast(x.message, 'err'); practiceToggle.disabled = false; }
  });
  const practiceCard = h('div', { class: 'card card-pad mb-lg practice-card' + (practice && practice.on ? ' on' : '') },
    h('div', { class: 'row between mb-sm' }, h('h3', {}, 'Practice mode ', h('span', { class: 'pill ' + (practice && practice.on ? 'st-live' : 'plain') }, practice && practice.on ? 'ON' : 'OFF')), practiceToggle),
    h('p', { class: 'small muted mb' }, practice && practice.allowed
      ? 'The demo switch. ON: practice orders flow to connected stores (send them from the Traffic page) and their numbers count on user dashboards — with no practice text shown to users. OFF: nothing practice-related is sent or shown; users see only their normal data.'
      : 'Only available when Zenad runs in development mode.'));

  mount(adminShell('overview',
    h('div', { class: 'page-head' }, h('div', {}, h('h1', {}, 'Admin overview'), h('p', {}, 'Users, payments and support at a glance.'))),
    practiceCard,
    h('div', { class: 'row mb' }, h('button', { class: 'btn btn-ghost btn-sm', onclick: async (e) => { e.target.disabled = true; try { const r = await api('/admin/email-test', { method: 'POST' }); toast(`Test email sent to ${r.to}. Check the inbox (and spam).`, 'ok'); } catch (x) { toast(x.message, 'err'); } e.target.disabled = false; } }, 'Send test email')),
    o && o.noTraffic ? h('a', { class: 'no-traffic-card mb-lg', href: '#/admin/traffic', style: 'display:block;text-decoration:none' }, h('b', {}, `${o.noTraffic} active campaign${o.noTraffic === 1 ? '' : 's'} with no traffic for a day`), h('p', { style: 'margin:4px 0 0' }, 'Open Traffic to see them and send traffic. You also get an email reminder every 6 hours.')) : null,
    h('div', { class: 'stats' },
      tile('users', 'Users', num(o.users), '#/admin/users'), tile('plus', 'New this week', num(o.newUsers), '#/admin/users'),
      tile('wallet', 'Credit held by users', usd(o.creditCents), '#/admin/users'), tile('check', 'Payments to confirm', num(o.pendingPayments), '#/admin/payments'),
      tile('play', 'Live campaigns', num(o.liveCampaigns), '#/admin/users'), tile('chat', 'Unread chats', num(o.unreadChats), '#/admin/support')),
    h('div', { class: 'two-col-eq' },
      h('div', { class: 'card card-pad' }, h('div', { class: 'row between mb' }, h('h3', {}, 'Payments to confirm'), h('a', { class: 'link-btn', href: '#/admin/payments' }, 'See all')),
        deps.deposits.length ? h('div', { class: 'stack' }, deps.deposits.slice(0, 5).map((d) => h('a', { class: 'mini-row', href: '#/admin/payments' }, coinLogo(coinOf(d.method), 28, d.coin), h('span', { class: 'od-t' }, h('b', {}, `${usd(d.amountCents)} · ${d.coin}`), h('small', {}, d.userEmail)), h('small', { class: 'muted' }, ago(d.submittedAt || d.createdAt)))))
          : h('p', { class: 'muted small' }, 'Nothing waiting.')),
      h('div', { class: 'card card-pad' }, h('div', { class: 'row between mb' }, h('h3', {}, 'Recent chats'), h('a', { class: 'link-btn', href: '#/admin/support' }, 'Open inbox')),
        sup.threads.length ? h('div', { class: 'stack' }, sup.threads.slice(0, 5).map((t) => h('a', { class: 'mini-row', href: '#/admin/support/' + t.userId }, h('span', { class: 'av sm' }, initial(t.email)), h('span', { class: 'od-t' }, h('b', {}, t.email, t.rank > 0 ? h('span', { class: 'pill plain plan-tag' }, t.plan) : null), h('small', {}, (t.lastFrom === 'admin' ? 'You: ' : '') + t.lastText)), t.unread ? h('span', { class: 'nbadge' }, t.unread) : h('small', { class: 'muted' }, ago(t.lastAt)))))
          : h('p', { class: 'muted small' }, 'No messages yet.')))));
}

const adminUsersState = { q: '' };
async function adminUsers() {
  adminLoading('users');
  const { users } = await api('/admin/users?q=' + encodeURIComponent(adminUsersState.q));
  const search = h('input', { class: 'input', type: 'search', placeholder: 'Search by email or name', 'aria-label': 'Search users' });
  search.value = adminUsersState.q;
  let t; search.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => { adminUsersState.q = search.value; adminUsers(); }, 400); });
  mount(adminShell('users',
    h('div', { class: 'page-head' }, h('div', {}, h('h1', {}, 'Users'), h('p', {}, `${users.length} ${users.length === 1 ? 'user' : 'users'}${adminUsersState.q ? ' found' : ''}`)), h('div', { class: 'search-box' }, search)),
    h('div', { class: 'card table-card' }, users.length ? h('table', { class: 'list' },
      h('thead', {}, h('tr', {}, h('th', {}, 'User'), h('th', {}, 'Plan'), h('th', {}, 'Ad credit'), h('th', {}, 'Campaigns'), h('th', {}, 'Joined'))),
      h('tbody', {}, users.map((u) => h('tr', { onclick: () => { location.hash = '#/admin/user/' + u.id; } },
        h('td', {}, h('div', { class: 'cell-brand' }, h('span', { class: 'logo' }, initial(u.email)), h('div', {}, h('b', {}, u.email), h('small', {}, (u.name || '—') + (u.isAdmin ? ' · admin' : ''))))),
        h('td', {}, h('span', { class: 'pill plain' }, u.plan || 'Free')), h('td', {}, usd(u.creditCents)), h('td', {}, num(u.campaigns)), h('td', {}, new Date(u.createdAt).toLocaleDateString()))))) : h('div', { class: 'card-pad' }, h('p', { class: 'muted' }, 'No users match.')))));
  if (adminUsersState.q) { search.focus(); search.setSelectionRange(search.value.length, search.value.length); }
}

async function adminUser(id) {
  adminLoading('users');
  const render = (d) => {
    const amt = h('input', { class: 'input', type: 'number', step: '0.01', min: '0.01', placeholder: 'Amount in USD', 'aria-label': 'Amount in US dollars' });
    const note = h('input', { class: 'input', maxlength: 200, placeholder: 'Reason (shown in the user\'s credit history)' });
    const adjust = async (sign, btn) => {
      const v = Number(amt.value); if (!(v > 0)) { toast('Enter an amount first.', 'err'); return; }
      btn.disabled = true;
      try { render(await api(`/admin/users/${id}/balance`, { method: 'POST', body: { amountUsd: sign * v, note: note.value.trim() || undefined } })); toast(sign > 0 ? 'Credit added.' : 'Credit removed.', 'ok'); }
      catch (x) { toast(x.message, 'err'); btn.disabled = false; }
    };
    const addBtn = h('button', { class: 'btn btn-ok' }, icon('plus', 16), 'Add credit'); addBtn.addEventListener('click', () => adjust(1, addBtn));
    const remBtn = h('button', { class: 'btn btn-bad' }, icon('x', 16), 'Remove credit'); remBtn.addEventListener('click', () => adjust(-1, remBtn));
    const addrRow = (a) => {
      const inp = h('input', { class: 'input mono', placeholder: 'Wallet address for this user' }); inp.value = a.override ? a.address : '';
      const save = h('button', { class: 'btn btn-primary btn-sm' }, 'Save');
      save.addEventListener('click', async () => { try { render(await api(`/admin/users/${id}/wallets/${a.method}`, { method: 'PUT', body: { address: inp.value.trim() } })); toast('Address updated.', 'ok'); } catch (x) { toast(x.message, 'err'); } });
      const reset = a.override ? h('button', { class: 'btn btn-quiet btn-sm' }, 'Use automatic') : null;
      if (reset) reset.addEventListener('click', async () => { try { render(await api(`/admin/users/${id}/wallets/${a.method}`, { method: 'PUT', body: { address: '' } })); toast('Back to the automatic address.', 'ok'); } catch (x) { toast(x.message, 'err'); } });
      return h('div', { class: 'addr-admin' },
        h('div', { class: 'row between' }, h('div', { class: 'row' }, coinLogo(a.logo, 28, a.coin), h('div', {}, h('b', {}, `${a.coin} · ${a.network}`), h('small', { class: 'muted block' }, !a.enabled ? 'Coin turned off' : a.override ? 'Custom address set by admin' : a.mode === 'shared' ? 'Shared address (same for everyone)' : 'Own address from the list'))),
          a.override ? h('span', { class: 'pill st-ready_to_launch' }, 'Custom') : null),
        h('code', { class: 'addr' }, a.address || 'No address'),
        h('div', { class: 'row addr-edit' }, inp, save, reset));
    };
    const u = d.user;
    mount(adminShell('users',
      h('a', { class: 'crumb', href: '#/admin/users' }, icon('back', 15), 'All users'),
      h('div', { class: 'camp-head' },
        h('div', { class: 'camp-title' }, h('span', { class: 'logo' }, initial(u.email)), h('div', {}, h('h1', {}, u.email), h('div', { class: 'meta' }, h('span', {}, u.name || 'No name'), h('span', {}, '·'), h('span', {}, 'Joined ' + new Date(u.createdAt).toLocaleDateString()), u.isAdmin ? h('span', { class: 'pill plain' }, 'Admin') : null))),
        h('a', { class: 'btn btn-primary', href: '#/admin/support/' + u.id }, icon('chat', 16), 'Open chat')),
      h('div', { class: 'two-col-eq' },
        h('div', { class: 'stack' },
          h('div', { class: 'card card-pad' },
            h('small', { class: 'muted' }, 'Ad credit balance'), h('div', { class: 'big-bal' }, usd(u.creditCents)),
            h('div', { class: 'stack mt-sm' }, amt, note, h('div', { class: 'row' }, addBtn, remBtn))),
          h('div', { class: 'card card-pad' },
            h('div', { class: 'row between mb-sm' }, h('h3', {}, 'Plan'), h('small', { class: 'muted' }, u.planExpiresAt ? 'Until ' + new Date(u.planExpiresAt).toLocaleDateString() : 'No expiry')),
            (() => {
              const sel = h('select', { class: 'input', 'aria-label': 'Plan' }, [['free', 'Free'], ['starter', 'Starter ($300/yr)'], ['growth', 'Growth ($540/yr)'], ['scale', 'Scale ($900/yr)']].map(([v, l]) => h('option', { value: v }, l)));
              sel.value = u.plan || 'free';
              const save = h('button', { class: 'btn btn-primary' }, 'Save plan');
              save.addEventListener('click', async () => { try { render(await api(`/admin/users/${id}/plan`, { method: 'PUT', body: { plan: sel.value } })); toast(sel.value === 'free' ? 'Moved to Free.' : 'Plan active for 1 year.', 'ok'); } catch (x) { toast(x.message, 'err'); } });
              return h('div', { class: 'row' }, sel, save);
            })(),
            h('p', { class: 'small muted mt-sm' }, 'A paid plan set here lasts one year from today (or adds a year to the same plan).'))),

        h('div', { class: 'card card-pad' }, h('h3', { class: 'mb' }, 'Deposit addresses'), h('p', { class: 'small muted mb' }, 'Set a custom address for this user, or leave empty to use the coin\'s automatic setting.'),
          h('div', { class: 'stack' }, d.addresses.map(addrRow)))),
      h('div', { class: 'two-col-eq mt' },
        h('div', { class: 'card table-card' }, h('div', { class: 'table-head' }, h('h3', {}, 'Credit history')),
          d.transactions.length ? h('table', { class: 'list static' }, h('thead', {}, h('tr', {}, h('th', {}, 'Date'), h('th', {}, 'Details'), h('th', {}, 'Amount'), h('th', {}, 'Balance'))),
            h('tbody', {}, d.transactions.map((t) => h('tr', {}, h('td', {}, new Date(t.at).toLocaleDateString()), h('td', {}, t.note || t.type), h('td', { class: t.amountCents >= 0 ? 'pos' : 'neg' }, (t.amountCents >= 0 ? '+' : '−') + usd(Math.abs(t.amountCents))), h('td', {}, usd(t.balanceAfterCents))))))
            : h('div', { class: 'card-pad' }, h('p', { class: 'muted small' }, 'No credit activity yet.'))),
        h('div', { class: 'card table-card' }, h('div', { class: 'table-head' }, h('h3', {}, 'Payments')),
          d.deposits.length ? h('table', { class: 'list static' }, h('thead', {}, h('tr', {}, h('th', {}, 'Date'), h('th', {}, 'Amount'), h('th', {}, 'Coin'), h('th', {}, 'Status'))),
            h('tbody', {}, d.deposits.map((x) => h('tr', {}, h('td', {}, new Date(x.createdAt).toLocaleDateString()), h('td', {}, usd(x.amountCents)), h('td', {}, `${x.coin} · ${x.network}`), h('td', {}, depPill(x.status))))))
            : h('div', { class: 'card-pad' }, h('p', { class: 'muted small' }, 'No payments yet.')))),
      h('div', { class: 'card table-card mt' }, h('div', { class: 'table-head' }, h('h3', {}, `Campaigns (${d.campaigns.length})`)),
        d.campaigns.length ? h('table', { class: 'list static' }, h('thead', {}, h('tr', {}, h('th', {}, 'Created'), h('th', {}, 'Goal'), h('th', {}, 'Budget'), h('th', {}, 'Status'))),
          h('tbody', {}, d.campaigns.map((c) => h('tr', {}, h('td', {}, new Date(c.createdAt).toLocaleDateString()), h('td', {}, (GOALS[c.goal] || [c.goal])[0]), h('td', {}, money(c.dailyBudget) + '/day'), h('td', {}, pill(c.status))))))
          : h('div', { class: 'card-pad' }, h('p', { class: 'muted small' }, 'No campaigns yet.')))));
  };
  render(await api('/admin/users/' + id));
}

async function adminSupport(userId) {
  adminLoading('support');
  const [{ threads }, conv] = await Promise.all([api('/admin/support'), userId ? api('/admin/support/' + userId) : Promise.resolve(null)]);
  refreshAdminCounts();
  const list = h('div', { class: 'thread-list' }, threads.length ? threads.map((t) => h('a', { class: 'thread' + (t.userId === userId ? ' on' : ''), href: '#/admin/support/' + t.userId },
    h('span', { class: 'av sm' }, initial(t.email)), h('span', { class: 'od-t' }, h('b', {}, t.email, t.rank > 0 ? h('span', { class: 'pill plain plan-tag' }, t.plan) : null), h('small', {}, (t.lastFrom === 'admin' ? 'You: ' : '') + t.lastText)),
    h('span', { class: 'th-r' }, h('small', { class: 'muted' }, ago(t.lastAt)), t.unread ? h('span', { class: 'nbadge' }, t.unread) : null)))
    : h('p', { class: 'muted small card-pad' }, 'No conversations yet. When users message support, they appear here.'));
  let pane;
  if (conv) {
    const chat = chatView({ messages: conv.messages, mineFrom: 'admin', placeholder: `Reply to ${conv.user.email}…`, onSend: async (text) => (await api('/admin/support/' + userId, { method: 'POST', body: { text } })).message });
    pane = h('div', { class: 'card chat-card' },
      h('div', { class: 'chat-head' }, h('a', { class: 'icon-btn show-sm', href: '#/admin/support', 'aria-label': 'Back to inbox' }, icon('back', 18)), h('span', { class: 'av sm' }, initial(conv.user.email)),
        h('div', { class: 'grow' }, h('b', {}, conv.user.email), h('small', { class: 'muted block' }, 'Ad credit ' + usd(conv.user.creditCents))), h('a', { class: 'btn btn-ghost btn-sm', href: '#/admin/user/' + userId }, 'View user')),
      chat.el);
    startPoll(async () => { try { const r = await api('/admin/support/' + userId); if (r.messages.length !== conv.messages.length) chat.setMessages(r.messages); } catch { /* retry */ } }, 6000);
  } else {
    pane = h('div', { class: 'card empty sm hide-sm' }, h('div', { class: 'art' }, icon('chat', 34)), h('h2', {}, 'Choose a conversation'), h('p', {}, 'Pick a user on the left to read and reply.'));
    startPoll(() => { if (!document.querySelector('.chat-input:focus')) adminSupport().catch(() => {}); }, 15000);
  }
  mount(adminShell('support',
    h('div', { class: 'page-head' + (conv ? ' hide-sm' : '') }, h('div', {}, h('h1', {}, 'Support inbox'), h('p', {}, 'Reply to users. They see your replies in their Support chat.'))),
    h('div', { class: 'inbox' + (conv ? ' has-conv' : '') }, h('div', { class: 'card inbox-list' }, list), pane)));
}

async function adminCoins() {
  adminLoading('coins');
  const { methods } = await api('/admin/payment-settings');
  const card = (m) => {
    const enabled = h('input', { type: 'checkbox', class: 'switch-input', id: 'en-' + m.id }); enabled.checked = m.enabled;
    const mode = { v: m.mode };
    const modes = h('div', { class: 'seg' });
    const paintModes = () => modes.replaceChildren(...[['shared', 'One address for everyone'], ['pool', 'Each user gets their own']].map(([k, l]) => h('button', { type: 'button', class: mode.v === k ? 'on' : '', onclick: () => { mode.v = k; paintModes(); hint.textContent = k === 'shared' ? 'Every user pays to the first address below.' : 'Each new user is given the next unused address from the list (one per line).'; } }, l)));
    const hint = h('p', { class: 'small muted' }, m.mode === 'shared' ? 'Every user pays to the first address below.' : 'Each new user is given the next unused address from the list (one per line).');
    paintModes();
    const box = h('textarea', { class: 'input mono', rows: 3, placeholder: 'One wallet address per line' }); box.value = m.addresses.join('\n');
    const save = h('button', { class: 'btn btn-primary' }, 'Save');
    save.addEventListener('click', async () => {
      save.disabled = true;
      try { await api('/admin/payment-settings/' + m.id, { method: 'PUT', body: { enabled: enabled.checked, mode: mode.v, addresses: box.value.split(/[\n,]/).map((s) => s.trim()).filter(Boolean) } }); toast(`${m.coin} on ${m.network} saved.`, 'ok'); adminCoins(); }
      catch (x) { toast(x.message, 'err'); save.disabled = false; }
    });
    return h('div', { class: 'card coin-admin' + (m.enabled ? '' : ' off') },
      h('div', { class: 'row between' }, h('div', { class: 'row' }, coinLogo(m.logo, 34, m.coin), h('div', {}, h('b', {}, m.coin), h('small', { class: 'muted block' }, m.network))),
        h('label', { class: 'switch', for: 'en-' + m.id }, enabled, h('span', { class: 'switch-ui' }), h('span', { class: 'switch-t' }, 'On'))),
      h('span', { class: 'label' }, 'How addresses work'), modes, hint,
      h('span', { class: 'label' }, 'Wallet address(es)'), box,
      m.addresses.some((a) => /^TEST-/i.test(a)) ? h('small', { class: 'warn-inline' }, 'These are placeholder addresses. Replace them with your real wallet addresses: until then users see this coin as "being set up".') : null,
      h('div', { class: 'row between' }, h('small', { class: 'muted' }, m.source === 'admin' ? 'Saved in the dashboard' : 'Coming from the .env file until you save'), save));
  };
  mount(adminShell('coins',
    h('div', { class: 'page-head' }, h('div', {}, h('h1', {}, 'Coins & addresses'), h('p', {}, 'Turn coins on or off, and set the wallet addresses users pay to.'))),
    h('div', { class: 'note mb-lg' }, icon('info', 16), h('span', {}, 'Changes apply straight away. Users who already have their own address keep it unless you remove it from the list or change it on their user page.')),
    h('div', { class: 'coin-admin-grid' }, methods.map(card))));
}

async function adminPayments() {
  adminLoading('payments');
  await refreshAdminCounts();
  const [{ deposits }, { transfers }] = await Promise.all([api('/admin/deposits?status=' + adminView.status), api('/admin/transfers?status=pending')]);
  const transferRow = (t) => h('div', { class: 'card admin-dep' },
    h('div', { class: 'row between' },
      h('div', { class: 'row' }, h('span', { class: 'logo' }, icon('store', 16)),
        h('div', {}, h('b', {}, `${usd(t.amountCents)} from ${t.partner}`), h('a', { class: 'small link-btn block', href: '#/admin/user/' + t.userId }, t.email),
          h('small', { class: 'muted block' }, `${t.storeName ? t.storeName + ' · ' : ''}${t.partner} ref ${t.partnerRef} · ${ago(t.createdAt)}`))),
      h('span', { class: 'pill st-awaiting_credit' }, 'To check')),
    h('p', { class: 'small muted' }, `The user moved this from their ${t.partner} ad balance. Check it in the ${t.partner} admin (transfer ref above), then add it to their Zenad ad credit.`),
    h('div', { class: 'row approve-row' },
      h('button', { class: 'btn btn-ok btn-sm', onclick: async (e) => { e.currentTarget.disabled = true; try { await api(`/admin/transfers/${t.id}/approve`, { method: 'POST' }); toast('Credit added and the user was emailed.', 'ok'); adminPayments(); } catch (x) { toast(x.message, 'err'); } } }, icon('check', 15), 'Approve & add credit'),
      h('button', { class: 'btn btn-bad btn-sm', onclick: async () => { try { await api(`/admin/transfers/${t.id}/reject`, { method: 'POST', body: { reason: 'We could not confirm this transfer.' } }); toast('Transfer rejected. The store returns the amount to the user.', 'ok'); adminPayments(); } catch (x) { toast(x.message, 'err'); } } }, icon('x', 15), 'Reject')));
  const tabs = h('div', { class: 'seg' }, [['submitted', 'To confirm'], ['awaiting_payment', 'Unpaid'], ['confirmed', 'Credited'], ['rejected', 'Rejected']].map(([k, l]) => h('button', { class: adminView.status === k ? 'on' : '', onclick: () => { adminView.status = k; adminPayments(); } }, l)));
  const row = (d) => {
    const amt = h('input', { class: 'input input-sm', type: 'number', min: 0.01, step: 0.01, 'aria-label': 'Credit in USD' }); amt.value = (d.amountCents / 100).toFixed(2);
    return h('div', { class: 'card admin-dep' },
      h('div', { class: 'row between' }, h('div', { class: 'row' }, coinLogo(coinOf(d.method), 30, d.coin), h('div', {}, h('b', {}, `${usd(d.amountCents)} · ${d.coin} on ${d.network}`, d.purpose === 'plan' ? h('span', { class: 'pill st-ready_to_launch plan-tag' }, `${d.plan} plan`) : null), h('a', { class: 'small link-btn block', href: '#/admin/user/' + d.userId }, d.userEmail), h('small', { class: 'muted block' }, `${d.reference} · ${ago(d.submittedAt || d.createdAt)}`))), depPill(d.status)),
      h('div', { class: 'review-item' }, h('small', {}, 'Sent to'), h('code', { class: 'addr' }, d.address)),
      d.txHash ? h('div', { class: 'review-item' }, h('small', {}, 'Transaction'), h('code', { class: 'addr' }, d.txHash), d.explorerUrl ? h('a', { class: 'link-btn', href: d.explorerUrl, target: '_blank', rel: 'noopener noreferrer' }, 'Check on block explorer ↗') : null) : null,
      d.status === 'submitted' ? h('div', { class: 'row approve-row' },
        h('label', { class: 'small muted' }, 'Credit (USD)'), amt,
        h('button', { class: 'btn btn-ok btn-sm', onclick: async (e) => { e.currentTarget.disabled = true; try { await api(`/admin/deposits/${d.id}/approve`, { method: 'POST', body: { creditUsd: Number(amt.value) } }); toast(d.purpose === 'plan' ? 'Payment confirmed and plan activated.' : 'Payment confirmed and credit added.', 'ok'); adminPayments(); } catch (x) { toast(x.message, 'err'); } } }, icon('check', 15), 'Confirm & credit'),
        h('button', { class: 'btn btn-bad btn-sm', onclick: async () => { try { await api(`/admin/deposits/${d.id}/reject`, { method: 'POST', body: { reason: 'We could not find this payment on the blockchain.' } }); toast('Payment rejected.', 'ok'); adminPayments(); } catch (x) { toast(x.message, 'err'); } } }, icon('x', 15), 'Reject')) : null);
  };
  mount(adminShell('payments',
    h('div', { class: 'page-head' }, h('div', {}, h('h1', {}, 'Payments'), h('p', {}, 'Check each transaction on the block explorer, then confirm to add the credit.')), tabs),
    transfers.length ? h('div', { class: 'stack mb-lg' }, h('h2', { class: 'section-title' }, `Credit moved from stores (${transfers.length})`), transfers.map(transferRow)) : null,
    deposits.length ? h('div', { class: 'stack' }, deposits.map(row)) : h('div', { class: 'card empty sm' }, h('div', { class: 'art' }, icon('wallet', 34)), h('h2', {}, 'Nothing here'), h('p', {}, 'No payments in this list.'))));
}

async function adminReviews() {
  adminLoading('reviews');
  await refreshAdminCounts();
  const { reviews } = await api('/admin/reviews');
  mount(adminShell('reviews',
    h('div', { class: 'page-head' }, h('div', {}, h('h1', {}, 'Ad reviews'), h('p', {}, 'Final check before ads run. Paid plans are listed first.'))),
    reviews.length ? h('div', { class: 'card table-card' }, h('table', { class: 'list' },
      h('thead', {}, h('tr', {}, h('th', {}, 'Campaign'), h('th', {}, 'Plan'), h('th', { class: 'hide-sm' }, 'Platforms'), h('th', { class: 'hide-sm' }, 'Budget'), h('th', {}, 'Sent'))),
      h('tbody', {}, reviews.map((r) => h('tr', { onclick: () => { location.hash = '#/admin/reviews/' + r.id; } },
        h('td', {}, h('div', { class: 'cell-brand' }, h('span', { class: 'logo' }, initial(r.brandName)), h('div', {}, h('b', {}, r.brandName), h('small', {}, r.userEmail + (r.partnerName ? ' · from ' + r.partnerName : ''))))),
        h('td', {}, h('span', { class: 'pill ' + (r.rank > 0 ? 'st-ready_to_launch' : 'plain') }, r.plan)),
        h('td', { class: 'hide-sm' }, h('div', { class: 'plat-list' }, r.platforms.map(plat))),
        h('td', { class: 'hide-sm' }, money(r.dailyBudget) + '/day' + (r.durationDays ? ` · ${r.durationDays}d` : '')),
        h('td', {}, ago(r.submittedAt)))))))
      : h('div', { class: 'card empty sm' }, h('div', { class: 'art' }, icon('shield', 34)), h('h2', {}, 'All caught up'), h('p', {}, 'When users send ads for review, they appear here.'))));
}

async function adminReview(id) {
  adminLoading('reviews');
  const d = await api('/admin/reviews/' + id);
  const c = d.campaign;
  const chosen = d.ads.filter((a) => a.status === 'approved');
  const note = h('textarea', { class: 'input', rows: 3, maxlength: 300, placeholder: 'What should the user change? (sent to them by email)' });
  const approveBtn = h('button', { class: 'btn btn-ok btn-lg', disabled: c.status !== 'admin_review' }, icon('check', 16), 'Approve and start');
  approveBtn.addEventListener('click', async () => {
    approveBtn.disabled = true;
    try { const r = await api(`/admin/reviews/${id}/approve`, { method: 'POST' }); toast(r.status === 'live' ? 'Approved. The campaign is running and the user was emailed.' : 'Approved. It starts when the user has ad credit (user emailed).', 'ok'); location.hash = '#/admin/reviews'; }
    catch (x) { toast(x.message, 'err'); approveBtn.disabled = false; }
  });
  const rejectBtn = h('button', { class: 'btn btn-bad', disabled: c.status !== 'admin_review' }, icon('x', 16), 'Ask for changes');
  rejectBtn.addEventListener('click', async () => {
    try { await api(`/admin/reviews/${id}/reject`, { method: 'POST', body: { note: note.value.trim() } }); toast('Sent back to the user.', 'ok'); location.hash = '#/admin/reviews'; }
    catch (x) { toast(x.message, 'err'); }
  });
  mount(adminShell('reviews',
    h('a', { class: 'crumb', href: '#/admin/reviews' }, icon('back', 15), 'All reviews'),
    h('div', { class: 'camp-head' },
      h('div', { class: 'camp-title' }, h('span', { class: 'logo' }, initial(c.brandName)),
        h('div', {}, h('h1', {}, c.brandName), h('div', { class: 'meta' }, pill(c.status), c.partnerName ? h('span', { class: 'pill plain' }, 'From ' + c.partnerName) : null, h('span', {}, money(c.dailyBudget) + ' / day'), h('span', {}, c.durationDays ? `${c.durationDays} days` : 'Until paused'))))),
    h('div', { class: 'camp-layout' },
      h('div', {},
        h('div', { class: 'section-bar' }, h('h2', {}, `Ads the user approved (${chosen.length})`)),
        h('div', { class: 'ads-grid' }, chosen.map((a) => h('div', { class: 'card ad-card' },
          phone({ brand: c.brandName, platform: a.platform, hook: a.hook, captions: a.captions, cta: a.cta, image: null }),
          h('div', { class: 'ad-info' }, h('div', { class: 'top' }, plat(a.platform)), h('div', {}, h('div', { class: 'label-sm' }, 'Hook'), h('div', { class: 'hook-text' }, a.hook)), h('p', { class: 'script open' }, a.script)))))),
      h('div', { class: 'side-col' },
        h('div', { class: 'card card-pad' }, h('h3', { class: 'mb' }, 'Account'),
          h('div', { class: 'stack' },
            h('div', { class: 'row between' }, h('span', {}, 'User'), h('b', {}, d.owner ? d.owner.email : '—')),
            h('div', { class: 'row between' }, h('span', {}, 'Plan'), h('b', {}, d.owner ? d.owner.plan : '—')),
            h('div', { class: 'row between' }, h('span', {}, 'Ad credit'), h('b', {}, d.owner ? usd(d.owner.creditCents) : '—')),
            h('div', { class: 'row between' }, h('span', {}, 'Website'), d.brand && d.brand.website ? h('a', { class: 'link-btn', href: d.brand.website, target: '_blank', rel: 'noopener noreferrer' }, 'Open ↗') : h('b', {}, '—')),
            h('div', { class: 'row between' }, h('span', {}, 'Platforms'), h('div', { class: 'plat-list' }, c.platforms.map(plat))))),
        h('div', { class: 'card card-pad' }, h('h3', { class: 'mb' }, 'Decision'),
          h('p', { class: 'small muted mb' }, 'Approving starts the ads on the platforms above (they spend the daily budget from the user\'s ad credit through the day) and emails the user.'),
          approveBtn, h('div', { class: 'field mt' }, note), rejectBtn)))));
}

async function adminTraffic() {
  adminLoading('traffic');
  const q = adminView.trafficQ || '';
  const [data, practice] = await Promise.all([api('/admin/traffic?q=' + encodeURIComponent(q)), api('/admin/practice').catch(() => null)]);
  adminCounts.noTraffic = (data.noTraffic || []).length;
  if (practice) adminCounts.practiceOn = practice.on;
  const sel = adminView.trafficCampaign && data.campaigns.find((c) => c.id === adminView.trafficCampaign) || data.campaigns[0] || null;
  if (sel) adminView.trafficCampaign = sel.id;

  const search = h('input', { class: 'input', placeholder: 'Search live campaigns by user email or brand', value: q, type: 'search' });
  search.addEventListener('keydown', (e) => { if (e.key === 'Enter') { adminView.trafficQ = search.value.trim(); adminTraffic(); } });
  // Live campaigns as a list: click one to send traffic to it.
  const pick = h('div', { class: 'camp-pick' }, data.campaigns.map((c) => h('button', { type: 'button', class: 'camp-pick-row' + (sel && c.id === sel.id ? ' on' : ''), onclick: () => { adminView.trafficCampaign = c.id; adminTraffic(); } },
    h('span', { class: 'logo' }, initial(c.name)),
    h('span', { class: 'cp-main' }, h('b', {}, c.name, c.noTrafficHours != null ? h('span', { class: 'no-traffic-tag' }, `Active · no traffic for ${c.noTrafficHours}h`) : null), h('small', {}, `${c.email}${c.partnerName ? ' · from ' + c.partnerName : ''} · ${money(c.dailyBudget)}/day`)),
    h('span', { class: 'plat-list hide-sm' }, c.platforms.map(plat)),
    h('span', { class: 'cp-nums' }, h('span', {}, h('b', {}, compact(c.totals.views)), ' views'), h('span', {}, h('b', {}, compact(c.totals.visits)), ' visits'), h('span', {}, h('b', {}, num(c.totals.sales)), ' sales')))));

  const numInput = (ph, v = '') => { const i = h('input', { class: 'input', type: 'number', min: 0, step: 1, placeholder: ph }); i.value = v; return i; };
  const val = (i) => Math.max(0, Math.floor(Number(i.value) || 0));

  // Record once
  const today = new Date().toISOString().slice(0, 10);
  const mDate = h('input', { class: 'input', type: 'date', max: today, value: today });
  const mViews = numInput('Views'), mVisits = numInput('Visits'), mSales = numInput('Sales');
  const defaultCountries = (sel.countries && sel.countries.length ? sel.countries : [sel.country || '']).filter(Boolean).join(', ');
  const mCountries = h('input', { class: 'input', placeholder: 'Country (defaults to campaign reach)', value: defaultCountries });
  const mStates = h('input', { class: 'input', placeholder: 'State / province', value: sel.state || '' });
  const mCities = h('input', { class: 'input', placeholder: 'City', value: sel.city || '' });
  const stateList = h('datalist', { id: 'zenad-state-list' });
  const cityList = h('datalist', { id: 'zenad-city-list' });
  mStates.setAttribute('list', 'zenad-state-list');
  mCities.setAttribute('list', 'zenad-city-list');
  zenadGeoStates(sel.country || mCountries.value).then((states) => stateList.replaceChildren(...states.map((name) => h('option', { value: name }))));
  zenadGeoCities(sel.country || mCountries.value, sel.state || mStates.value).then((cities) => cityList.replaceChildren(...cities.slice(0, 500).map((name) => h('option', { value: name }))));
  mCountries.addEventListener('change', () => {
    const country = mCountries.value.split(',')[0].trim();
    zenadGeoStates(country).then((states) => stateList.replaceChildren(...states.map((name) => h('option', { value: name }))));
    zenadGeoCities(country).then((cities) => cityList.replaceChildren(...cities.slice(0, 500).map((name) => h('option', { value: name }))));
  });
  mStates.addEventListener('change', () => zenadGeoCities(mCountries.value.split(',')[0].trim(), mStates.value).then((cities) => cityList.replaceChildren(...cities.slice(0, 500).map((name) => h('option', { value: name })))));
  const recordBtn = h('button', { class: 'btn btn-primary', disabled: !sel || sel.status !== 'live' }, icon('plus', 15), 'Add to campaign');
  recordBtn.addEventListener('click', async () => {
    recordBtn.disabled = true;
    try {
      const result = await api('/admin/traffic/record', { method: 'POST', body: { campaignId: sel.id, date: mDate.value, views: val(mViews), visits: val(mVisits), sales: val(mSales), countries: mCountries.value.split(',').map((x) => x.trim()).filter((x) => x.length > 1), states: mStates.value.split(',').map((x) => x.trim()).filter(Boolean), cities: mCities.value.split(',').map((x) => x.trim()).filter(Boolean) } });
      const spent = Number(result.spendCents) || 0;
      toast(spent > 0
        ? `Added. $${(spent / 100).toFixed(2)} of accrued ad spend was debited from credit. Analytics updated; Shoplinea syncs within a minute.`
        : 'Added. Campaign spend is debited from ad credit at its daily budget as it runs. Analytics updated; Shoplinea syncs within a minute.', 'ok');
      adminTraffic();
    }
    catch (x) { toast(x.message, 'err'); recordBtn.disabled = false; }
  });

  // Automation
  const aEvery = numInput('Minutes', 5), aHours = numInput('Hours', 5);
  const rangeRow = (label, lo, hi) => { const a = numInput('Min', lo), b = numInput('Max', hi); return { a, b, el: h('div', { class: 'range-row' }, h('span', {}, label), a, h('span', { class: 'muted' }, 'to'), b) }; };
  const rv = rangeRow('Views', 200, 500), rvi = rangeRow('Visits', 30, 120), rs = rangeRow('Sales', 5, 20);
  const preview = h('p', { class: 'small muted' });
  const updatePreview = () => {
    const ticks = Math.max(1, Math.floor((Number(aHours.value) * 60) / Math.max(1, Number(aEvery.value) || 1)) + 1);
    preview.textContent = `${ticks} steps · about ${Math.round(ticks * (val(rv.a) + val(rv.b)) / 2).toLocaleString()} views, ${Math.round(ticks * (val(rvi.a) + val(rvi.b)) / 2).toLocaleString()} visits and ${Math.round(ticks * (val(rs.a) + val(rs.b)) / 2).toLocaleString()} sales in total. Visits are capped at that step's views, and sales at its visits.`;
  };
  [aEvery, aHours, rv.a, rv.b, rvi.a, rvi.b, rs.a, rs.b].forEach((i) => i.addEventListener('input', updatePreview)); updatePreview();
  const startBtn = h('button', { class: 'btn btn-accent', disabled: !sel || !sel.isTest || sel.status !== 'live' }, icon('play', 15), 'Start automation');
  startBtn.addEventListener('click', async () => {
    startBtn.disabled = true;
    try {
      await api('/admin/traffic/runs', { method: 'POST', body: { campaignId: sel.id, everyMinutes: val(aEvery), hours: Number(aHours.value) || 0,
        views: { min: val(rv.a), max: val(rv.b) }, visits: { min: val(rvi.a), max: val(rvi.b) }, sales: { min: val(rs.a), max: val(rs.b) } } });
      toast('Automation started. The first step ran now.', 'ok'); adminTraffic();
    } catch (x) { toast(x.message, 'err'); startBtn.disabled = false; }
  });

  const runRow = (r) => h('tr', {},
    h('td', {}, h('b', {}, r.campaignName || 'Campaign'), h('small', { class: 'muted block' }, r.kind === 'auto' ? `Every ${r.everyMinutes} min until ${new Date(r.endsAt).toLocaleString()}` : 'Recorded once')),
    h('td', {}, num0(r.totals.views)), h('td', {}, num0(r.totals.visits)), h('td', {}, num0(r.totals.sales)),
    h('td', {}, r.kind === 'auto' ? `${r.ticks} step${r.ticks === 1 ? '' : 's'}` : '—'),
    h('td', {}, h('span', { class: 'pill ' + (r.status === 'running' ? 'st-live' : 'plain') }, r.status === 'running' ? 'Running' : r.status === 'done' ? 'Done' : 'Stopped')),
    h('td', {}, r.status === 'running' ? h('button', { class: 'btn btn-bad btn-sm', onclick: async () => { try { await api(`/admin/traffic/runs/${r.id}/stop`, { method: 'POST' }); toast('Stopped.', 'ok'); adminTraffic(); } catch (x) { toast(x.message, 'err'); } } }, 'Stop') : null));
  const num0 = (n) => (n || 0).toLocaleString();

  mount(adminShell('traffic',
    h('div', { class: 'page-head' }, h('div', {}, h('h1', {}, 'Traffic'), h('p', {}, 'Add views, visits and sales to a campaign. They show in the user\'s analytics straight away.'))),
    data.noTraffic && data.noTraffic.length ? h('div', { class: 'no-traffic-card mb-lg' },
      h('b', {}, `${data.noTraffic.length} active campaign${data.noTraffic.length === 1 ? '' : 's'} with no traffic for a day`),
      h('p', {}, 'You get an email reminder about these every 6 hours. Click one to send it traffic.'),
      h('div', { class: 'no-traffic-list' }, data.noTraffic.map((x) => h('button', { type: 'button', onclick: () => { adminView.trafficCampaign = x.id; adminTraffic(); } }, h('b', {}, x.name), ` · ${x.email} · ${x.hours}h`)))) : null,
    h('div', { class: 'card card-pad mb-lg' },
      h('div', { class: 'row between mb-sm' }, h('h3', {}, `Live campaigns (${data.campaigns.length})`), h('small', { class: 'muted' }, 'Click a campaign to send traffic to it')),
      h('div', { class: 'field' }, search),
      data.campaigns.length ? pick : h('p', { class: 'muted' }, q ? 'No live campaigns match.' : 'No live campaigns yet.'),
      sel ? h('p', { class: 'small mt-sm' }, h('b', {}, 'Selected: '), `${sel.name} · ${sel.email}`) : null,
      null),
    sel ? h('div', {},
      h('div', { class: 'card card-pad' },
        h('h3', {}, 'Record traffic once'),
        h('p', { class: 'small muted mb' }, 'For numbers already delivered. Live campaigns spend from ad credit at their daily budget; this entry reconciles accrued spend and records the debit in credit history. The user sees a note in their activity feed.'),
        h('div', { class: 'stack' }, h('div', { class: 'field' }, h('label', { class: 'label' }, 'Day'), mDate),
          h('div', { class: 'grid-3' }, h('div', { class: 'field' }, h('label', { class: 'label' }, 'Views'), mViews), h('div', { class: 'field' }, h('label', { class: 'label' }, 'Visits'), mVisits), h('div', { class: 'field' }, h('label', { class: 'label' }, 'Sales'), mSales)),
          h('div', { class: 'grid-3' },
            h('div', { class: 'field' }, h('label', { class: 'label' }, 'Country'), mCountries, stateList, cityList),
            h('div', { class: 'field' }, h('label', { class: 'label' }, 'State / province'), mStates),
            h('div', { class: 'field' }, h('label', { class: 'label' }, 'City'), mCities)),
          h('span', { class: 'hint' }, 'Defaults come from the campaign/store reach. Free public location suggestions help avoid typos.') ,
          h('p', { class: 'small muted' }, 'While practice mode is on, the sales you add here also appear on the store\'s Orders page as practice orders.'),
          recordBtn))) : null,
    practice ? practiceCard(practice, sel) : null,
    h('div', { class: 'card table-card mt' }, h('div', { class: 'table-head' }, h('h3', {}, 'Recent traffic')),
      data.runs.length ? h('table', { class: 'list static' },
        h('thead', {}, h('tr', {}, h('th', {}, 'Campaign'), h('th', {}, 'Views'), h('th', {}, 'Visits'), h('th', {}, 'Sales'), h('th', {}, 'Progress'), h('th', {}, 'Status'), h('th', {}, ''))),
        h('tbody', {}, data.runs.map(runRow))) : h('div', { class: 'card-pad' }, h('p', { class: 'muted' }, 'Nothing added yet.')))));
  if (data.runs.some((x) => x.status === 'running')) {
    clearTimeout(adminView.trafficTimer);
    adminView.trafficTimer = setTimeout(() => { if (location.hash.startsWith('#/admin/traffic')) adminTraffic(); }, 30000);
  }
}

async function adminRoute(sub, id) {
  if (!me.isAdmin) { location.hash = '#/dashboard'; return; }
  if (!adminCounts.loaded) { adminCounts.loaded = true; await refreshAdminCounts(); }
  if (!sub) return adminOverview();
  if (sub === 'reviews') return id ? adminReview(id) : adminReviews();
  if (sub === 'traffic') return adminTraffic();
  if (sub === 'users') return adminUsers();
  if (sub === 'user' && id) return adminUser(id);
  if (sub === 'support') return adminSupport(id);
  if (sub === 'payments') return adminPayments();
  if (sub === 'coins') return adminCoins();
  return adminOverview();
}


/* ================================================================= ROUTER */
async function route() {
  stopPayTimer();
  const [, page, arg, arg2] = location.hash.split('/');
  const scrollTo = { how: 'how', features: 'features', pricing: 'pricing', faq: 'faq' }[page];
  const guarded = ['dashboard', 'new', 'campaign', 'analytics', 'keys', 'setup', 'billing', 'admin', 'support', 'plans'];
  try {
    if (guarded.includes(page) && !me) { location.hash = '#/login'; return; }
    if ((page === 'login' || page === 'signup') && me) { location.hash = me.isAdmin ? '#/admin' : '#/dashboard'; return; }
    // First step for every new account: create an API key.
    if (me && guarded.includes(page) && !['setup', 'admin', 'support'].includes(page) && !me.isAdmin && !(me.setup && me.setup.hasKey)) { location.hash = '#/setup'; return; }
    if (page === 'setup') return setupPage();
    if (page === 'keys') return await keysPage();
    if (scrollTo) { landing(); requestAnimationFrame(() => document.getElementById(scrollTo)?.scrollIntoView({ block: 'start' })); return; }
    if (page === 'about') return aboutPage();
    if (page === 'payments') return paymentsPage();
    if (page === 'privacy') return privacyPage();
    if (page === 'terms') return termsPage();
    if (page === 'cookies') return cookiesPage();
    if (page === 'login') return authPage('login');
    if (page === 'signup') return authPage('signup');
    if (page === 'dashboard') return await dashboard();
    if (page === 'new') return newCampaign();
    if (page === 'campaign' && arg) return await campaignPage(arg);
    if (page === 'analytics') return await analyticsPage();
    if (page === 'billing') { const keep = billingView.keep; billingView.keep = false; return await billingPage(arg, !keep); }
    if (page === 'plans') return await plansPage();
    if (page === 'admin') return await adminRoute(arg, arg2);
    if (page === 'support') return await supportPage(arg);
    landing();
  } catch (x) {
    if (x.status === 401) { me = null; location.hash = '#/login'; return; }
    if (x.status === 404 && x.message === 'Not found.') x.message = 'The server is running an older version. Restart it to load the latest update: press Ctrl+C in the server window, then run npm run dev.';
    const box = h('div', { class: 'card empty' }, h('div', { class: 'art' }, icon('info', 40)), h('h2', {}, 'Something went wrong'), h('p', {}, x.message), h('a', { class: 'btn btn-primary', href: '#/dashboard' }, 'Back to campaigns'));
    mount(me ? shell('', box) : box);
  }
}

window.addEventListener('hashchange', route);
(async () => {
  try { ({ user: me } = await api('/auth/me')); } catch { me = null; }
  route();
})();

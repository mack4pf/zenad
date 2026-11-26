// Zenad AI built-in creative engine. Writes hooks, scripts, captions, storyboards and an
// audience plan from the business details, with no outside AI service and no API key.
// Server-only: never sent to clients.

/* ------------------------------------------------------------------ data */
const CATEGORIES = require('./niches'); // big niche catalogue, with common misspellings
const GENERIC = {
  id: 'general', noun: 'service', pains: ['wasting time and money on things that do not work', 'complicated, slow service'],
  desires: ['results without the stress', 'a simpler way to get it done'],
  interests: ['Small business', 'Online shopping', 'Local services'], show: 'the product or service in use, close and clear',
};

const CTA = {
  sales: ['Shop now', 'Order today', 'Get yours'], leads: ['Get a free quote', 'Book a call', 'Sign up free'],
  installs: ['Install now', 'Download free', 'Get the app'], traffic: ['Learn more', 'See how it works', 'Visit us'],
  awareness: ['Discover more', 'Meet us', 'Follow us'],
};
const STEPS = {
  sales: ['pick your favourite.', 'order in a few taps, and we handle the rest.'],
  installs: ['download the app.', 'set it up in a couple of minutes.'],
  leads: ['tell us what you need.', 'get a free quote, fast.'],
  traffic: ['see what we do.', 'find what fits you.'],
  awareness: ['see what we do.', 'find what fits you.'],
};
const TONE = {
  friendly: { open: 'Okay,', close: 'You are going to love it.' },
  bold: { open: 'Listen.', close: 'Do not wait on this one.' },
  professional: { open: '', close: 'See the difference for yourself.' },
  playful: { open: 'Not gonna lie,', close: 'Your future self says thanks.' },
  luxury: { open: '', close: 'Made for those who expect more.' },
};

/* -------------------------------------------------------------- helpers */
const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
const clean = (s) => String(s || '').replace(/\s+/g, ' ').trim();
const lower = (s) => (s ? s[0].toLowerCase() + s.slice(1) : s);
const words = (s, n) => { const w = clean(s).split(' '); return w.length > n ? w.slice(0, n).join(' ') : w.join(' '); };
const shuffle = (arr) => { const a = [...arr]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

// Edit distance, for spotting misspellings ("jewery" -> "jewelry").
function dist(a, b) {
  if (Math.abs(a.length - b.length) > 2) return 9;
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}
const close = (w, k) => w.length >= 4 && !k.includes(' ') && dist(w, k) <= (k.length >= 7 ? 2 : 1);
const tokens = (t) => t.toLowerCase().split(/[^a-z0-9'&-]+/).filter(Boolean);

// Picks the niche: whole keywords score 2, near-misspellings 1.5; the store's product names count double.
function detectCategory(text, productText = '') {
  const score = (src, w) => {
    const t = ' ' + src.toLowerCase().replace(/[^a-z0-9'& -]+/g, ' ') + ' ';
    const toks = tokens(src);
    return CATEGORIES.map((c) => c.kw.reduce((n, k) => n + (t.includes(` ${k} `) || (k.length > 4 && t.includes(k)) ? 2 * w : toks.some((x) => close(x, k)) ? 1.5 * w : 0), 0));
  };
  const a = score(text, 1), b = productText ? score(productText, 2) : CATEGORIES.map(() => 0);
  let best = GENERIC, top = 0;
  CATEGORIES.forEach((c, i) => { if (a[i] + b[i] > top) { top = a[i] + b[i]; best = c; } });
  return best;
}

// Fixes common misspellings in the user's own words before they go into an ad.
const TYPOS = { jewery: 'jewellery', jewlery: 'jewellery', jewelery: 'jewellery', jewellry: 'jewellery', juwelry: 'jewellery', peopel: 'people', poeple: 'people', pepole: 'people',
  perfum: 'perfume', perfurm: 'perfume', fragance: 'fragrance', cloths: 'clothes', fashon: 'fashion', snickers: 'sneakers', sneekers: 'sneakers', skincear: 'skincare', skinkare: 'skincare',
  makup: 'makeup', resturant: 'restaurant', electonics: 'electronics', furnitures: 'furniture', funiture: 'furniture', grocerie: 'groceries', neckless: 'necklace', braclet: 'bracelet',
  earing: 'earring', diamon: 'diamond', wach: 'watch', sunglases: 'sunglasses', decore: 'decor', hare: 'hair', wiggs: 'wigs', beg: 'bag', fone: 'phone', kidz: 'kids', bebe: 'baby',
  qaulity: 'quality', quailty: 'quality', beautifull: 'beautiful', afordable: 'affordable', affordible: 'affordable', accesories: 'accessories', accessorie: 'accessories', acessories: 'accessories', womens: "women's", mens: "men's" };
const fixTypos = (txt) => String(txt || '').replace(/[A-Za-z']+/g, (w) => {
  const f = TYPOS[w.toLowerCase()];
  return f ? (w[0] === w[0].toUpperCase() ? cap(f) : f) : w;
});
const GENERIC_AUDIENCE = /^(people|everyone|everybody|anyone|all|you|customers|clients|buyers|the public|men and women|all people|all ages)$/i;
const short = (name) => words(String(name || '').replace(/\s*[([].*?[)\]]/g, ''), 6);

// "Natural skincare for busy women in the United States who want a simple routine." ->
//   product "natural skincare", audience "busy women in the United States"
function parseDescription(desc, brandName) {
  const text = clean(desc).replace(/[.!?]+$/, '');
  const first = text.split(/[.!?]/)[0] || '';
  const m = first.match(/^(.*?)\s+(?:(?:made|designed|built|created|perfect|ideal)\s+)?for\s+(.+?)(?:\s+who\s+.*|\s+that\s+.*|,.*)?$/i);
  let product = m ? m[1] : first;
  let audience = m ? m[2] : '';
  product = product.replace(/^(we|i)\s+(sell|make|offer|provide|do)\s+/i, '').replace(/^(a|an|the)\s+/i, '');
  if (!product || product.length > 70) product = words(product, 8) || brandName;
  return { product: lower(clean(product)), audience: clean(audience).slice(0, 80) };
}

function parseRules(rules = []) {
  const banned = [], mustSay = [];
  for (const r of rules) {
    const never = r.match(/\b(?:never|don'?t|do not|avoid)\s+(?:mention|say|use|talk about)\s+(.+)/i);
    if (never) banned.push(...never[1].replace(/["“”']/g, '').split(/,|\bor\b|\band\b/).map((x) => clean(x).toLowerCase()).filter((x) => x.length > 1));
    const always = r.match(/\b(?:always|must)\s+(?:say|mention|include|add)\s+["“]?(.+?)["”]?\s*$/i);
    if (always) mustSay.push(clean(always[1]).replace(/^["“]|["”]$/g, ''));
  }
  return { banned, mustSay: mustSay.map((x) => cap(x).replace(/[^.!?]$/, (m) => m + '.')) };
}
const isClean = (text, banned) => !banned.some((b) => text.toLowerCase().includes(b));
const dropBanned = (sentences, banned) => sentences.filter((s) => s && isClean(s, banned));

/* -------------------------------------------------------------- hooks */
// Each formula returns a hook (max ~14 words). Tagged with the platforms it suits best.
const HOOKS = [
  { id: 'problem', fit: ['facebook', 'instagram', 'youtube'], make: (c) => `Tired of ${c.pain}?` },
  { id: 'pov', fit: ['tiktok', 'snapchat', 'instagram'], make: (c) => `POV: you finally found ${c.desire}.` },
  { id: 'stop', fit: ['tiktok', 'youtube', 'snapchat'], make: (c) => `Stop scrolling if you want ${c.desire}.` },
  { id: 'before', fit: ['tiktok', 'facebook', 'youtube'], make: (c) => (c.buy ? `Watch this before you spend another dollar on ${c.buy}.` : null) },
  { id: 'beforeIntl', fit: ['tiktok', 'facebook', 'youtube'], make: (c) => (c.buy ? `Watch this before you buy ${c.buy} again.` : null) },
  { id: 'howto', fit: ['youtube', 'instagram', 'facebook'], make: (c) => `How to get ${c.desire}, without the stress.` },
  { id: 'reasons', fit: ['facebook', 'instagram', 'snapchat'], make: (c) => `3 reasons to try ${c.brand} this week.` },
  { id: 'nobody', fit: ['tiktok', 'snapchat'], make: (c) => `Why is nobody talking about ${c.brand}?` },
  { id: 'surprise', fit: ['tiktok', 'instagram', 'snapchat'], make: (c) => `I did not expect ${c.brand} to be this good.` },
  { id: 'local', fit: ['facebook', 'instagram', 'tiktok', 'snapchat'], make: (c) => (c.place ? `${c.place}, this one is for you.` : null) },
  { id: 'simple', fit: ['instagram', 'facebook', 'youtube'], make: (c) => (c.desire.split(' ').length <= 5 ? `${cap(c.desire)}, made easy.` : null) },
  { id: 'audience', fit: ['facebook', 'instagram', 'youtube'], make: (c) => (c.audience ? `Made for ${c.audience}. Here is why.` : null) },
  // Hooks about the exact product this ad features.
  { id: 'item', fit: ['tiktok', 'instagram', 'facebook', 'snapchat', 'youtube'], make: (c) => (c.item ? `The ${c.item} everyone keeps asking about.` : null) },
  { id: 'itemPrice', fit: ['facebook', 'instagram', 'tiktok', 'snapchat'], make: (c) => (c.item && c.price ? `${c.item}, just ${c.price}. Here is why it sells out.` : null) },
  { id: 'itemDesire', fit: ['instagram', 'youtube', 'facebook'], make: (c) => (c.item ? `${c.item}: ${c.desire}.` : null) },
];

/* --------------------------------------------------------- script styles */
function scriptFor(style, c, hook, cta) {
  const t = TONE[c.tone] || TONE.friendly;
  const productLine = c.storeOnly ? `Meet ${c.brand}, your new favourite place for ${c.buy || c.noun}.` : c.item ? `Meet the ${c.item} from ${c.brand}${c.price ? `, just ${c.price}` : ''}.` : `Meet ${c.brand}: ${c.product}${c.audience ? ` made for ${c.audience}` : ''}.`;
  const lines = {
    realistic: [hook, `Say goodbye to ${hook.includes(c.pain) ? c.pain2 : c.pain}.`, productLine, `It is the simple way to get ${c.desire}.`, t.close, `${cta}.`],
    demo: [hook, `Here is how ${c.brand} works.`, `Step one: ${STEPS[c.goal][0]}`, `Step two: ${STEPS[c.goal][1]}`, `Step three: enjoy ${c.desire}.`, `${cta}.`],
    ugc: [hook, `${t.open || 'So,'} I have tried a lot of ${c.noun}, and ${c.brand} is the one I keep coming back to.`, c.item ? `I got the ${c.item}${c.price ? ` for ${c.price}` : ''}, and no more ${c.pain}.` : `It is ${c.product}, and it fixed my problem with ${c.pain}.`, `If you want ${c.desire}, try it.`, `${cta}, you will thank me later.`],
    carousel: [hook, `Card 1: the problem: ${c.pain}.`, `Card 2: the fix: ${c.brand}, ${c.product}.`, `Card 3: the result: ${c.desire}.`, `Card 4: ${cta}.`],
  };
  return (lines[style] || lines.realistic).map(clean);
}

function storyboardFor(style, platform, c, hook, cta, imageHint) {
  const show = c.item ? `the ${c.item}: ${c.show}` : imageHint || c.show;
  const vertical = ['tiktok', 'snapchat', 'instagram', 'youtube'].includes(platform);
  const frame = vertical ? 'Vertical 9:16.' : 'Square 1:1.';
  const boards = {
    realistic: [
      [`${frame} Fast close-up showing the frustration of ${c.pain}. Bold hook text on screen.`, hook],
      [`Quick cut to ${show}.`, c.item ? `Meet the ${c.item}.` : `Meet ${c.brand}.`],
      [`Person enjoying the result, warm natural light.`, `The simple way to get ${c.desire}.`],
      [`Logo and offer card, button animates in.`, `${cta}.`],
    ],
    demo: [
      [`${frame} Hook text over ${show}.`, hook],
      ['Hands-on shot of step one, on-screen label "1".', cap(STEPS[c.goal][0])],
      ['Step two in action, on-screen label "2".', cap(STEPS[c.goal][1])],
      ['Final result, smiling customer, logo end card.', `${cta}.`],
    ],
    ugc: [
      [`${frame} Selfie-style, creator talks straight to camera, captions on.`, hook],
      [`Creator holds up or shows ${show}.`, `I keep coming back to ${c.brand}.`],
      ['Creator reacts honestly while using it, quick jump cuts.', `It fixed my problem with ${c.pain}.`],
      ['Creator points to the button, text "link below".', `${cta}.`],
    ],
    carousel: [
      [`Card 1: bold text on brand colour, "${words(c.pain, 6)}?"`, hook],
      [`Card 2: ${show}.`, `${c.brand}: ${c.product}.`],
      [`Card 3: the result, "${words(c.desire, 6)}".`, `Get ${c.desire}.`],
      ['Card 4: logo, offer and button.', `${cta}.`],
    ],
  };
  return (boards[style] || boards.realistic).map(([visual, voiceover], i) => ({ scene: i + 1, visual: clean(visual).slice(0, 300), voiceover: clean(voiceover).slice(0, 300) }));
}

/* ------------------------------------------------------------- generate */
// tier (from the user's plan): how many ad versions per platform, whether risky wording is
// swapped for safe wording up front, and how much audience detail is produced.
function generateBuiltin({ brand, campaign, assets = [], tier = {} }) {
  const perPlatform = Math.max(1, Math.min(4, tier.adsPerPlatform || 2));
  const safeRewrite = !!tier.safeRewrite;
  const depth = tier.audienceDepth || 4;
  const policy = safeRewrite ? require('./policy') : null;
  const featured = (campaign.products || []).filter((p) => p && p.name);
  if (brand.name && brand.name === brand.name.toLowerCase()) brand = { ...brand, name: brand.name.replace(/\b[a-z]/g, (m) => m.toUpperCase()) }; // "elons jewery" -> "Elons Jewery"
  const text = `${brand.name} ${brand.description || ''} ${brand.website || ''}`;
  const cat = detectCategory(text, featured.map((p) => p.name).join(' . '));
  const parsed = parseDescription(fixTypos(brand.description || ''), brand.name);
  if (GENERIC_AUDIENCE.test(parsed.audience)) parsed.audience = '';
  const { banned, mustSay } = parseRules(brand.rules || []);
  const city = (`${brand.description || ''}`.match(/\bin ([A-Z][a-z]+(?: [A-Z][a-z]+)?)/) || [])[1];
  const place = clean(city || brand.country || '');
  const isUsMarket = /united states|usa|us|new york|los angeles|chicago/i.test(`${place} ${brand.description || ''}`);
  const product = parsed.product && parsed.product !== brand.name.toLowerCase() && !/^(store|shop|online store|business|brand|company)$/i.test(parsed.product) ? parsed.product : cat.noun === 'service' ? 'the easy option' : `${cat.noun} done right`;
  const audience = parsed.audience;
  // "jewellery store" / "fashion shop": no real product phrase, so the ad talks about the store instead.
  const storeOnly = /^\S+(\s\S+)?\s+(store|shop|boutique|brand|business|company|outlet|hub|plug)$/i.test(product) || product === `${cat.noun} done right`;
  const ctas = CTA[campaign.goal] || CTA.traffic;
  const imgs = assets.filter((a) => a.kind !== 'logo');
  const imageHint = imgs.length ? `your ${imgs[0].kind === 'lifestyle' ? 'lifestyle photo' : 'product photo'} with a slow zoom` : null;

  const ads = [];
  for (const platform of campaign.platforms) {
    const fitting = HOOKS.filter((f) => f.fit.includes(platform) && (f.id !== 'before' || isUsMarket) && (f.id !== 'beforeIntl' || !isUsMarket));
    const pool = [...shuffle(fitting), ...shuffle(HOOKS.filter((f) => !fitting.includes(f)))];
    const pains = shuffle(cat.pains), desires = shuffle(cat.desires);
    let made = 0;
    for (const f of pool) {
      if (made === perPlatform) break;
      const fp = featured.length ? featured[(ads.length + made) % featured.length] : null; // the store product this ad features
      const c = { brand: brand.name, product, audience, place, pain: pains[made % pains.length], desire: desires[made % desires.length], noun: cat.noun, buy: cat.buy, goal: campaign.goal, tone: brand.tone, show: cat.show,
        storeOnly, pain2: pains[(made + 1) % pains.length], item: fp ? short(fp.name) : null, price: fp && fp.price ? `$${Number(fp.price).toFixed(2).replace(/\.00$/, '')}` : null };
      const hook = f.make(c);
      if (!hook || !isClean(hook, banned)) continue;
      if (policy && !policy.check(hook).ok) continue; // pick a safer hook instead
      const cta = ctas[made % ctas.length];

      if (platform === 'google') {
        // Google Search: headline-style copy instead of a video script.
        const headlines = [`${brand.name}: ${cap(c.desire)}`, `${cap(product)}${place ? ` in ${place}` : ''}`, `${cta} | ${brand.name}`].map((h) => h.slice(0, 60));
        const descs = dropBanned([`${cap(product)}${audience ? ` for ${audience}` : ''}. Say goodbye to ${c.pain}.`, `Get ${c.desire} with ${brand.name}. ${cta}.`, ...mustSay], banned);
        ads.push({
          platform, hook: made === 0 ? headlines[0] : `${cap(c.desire)} with ${brand.name}`.slice(0, 120), cta,
          script: descs.join(' ').slice(0, 900),
          captions: dropBanned([...headlines, ...mustSay], banned).map((x) => x.replace(/\.$/, '')).slice(0, 5),
          storyboard: [
            { scene: 1, visual: 'Search result: headline 1 and 2 with your site link.', voiceover: headlines.slice(0, 2).join(' | ') },
            { scene: 2, visual: 'Description line under the headlines.', voiceover: descs[0] || '' },
            { scene: 3, visual: imgs.length ? 'Image extension using your product photo.' : 'Sitelinks to your main pages.', voiceover: headlines[2] },
          ],
        });
        made++;
        continue;
      }

      const script = dropBanned([...scriptFor(campaign.style, c, hook, cta), ...mustSay], banned).join(' ');
      const captions = dropBanned([
        hook.split(' ').length <= 8 ? hook : `Meet ${brand.name}`,
        cap(c.desire),
        ...mustSay,
        cta,
      ], banned).map((x) => x.replace(/\.$/, '')).slice(0, 4);
      ads.push({
        platform, hook, cta, captions,
        script: script.split(' ').slice(0, 110).join(' ').slice(0, 900),
        storyboard: storyboardFor(campaign.style, platform, c, hook, cta, imageHint),
        ...(fp ? { product: fp.name } : {}),
      });
      made++;
    }
  }

  const where = place || 'your market';
  const who = audience || `people in ${where} who want ${cat.desires[0]}`;
  return {
    ads,
    audience: {
      summary: clean(`${cap(who)}${audience && place && !/\bin\s/i.test(audience) ? ` in ${place}` : ''}, interested in ${cat.interests.slice(0, 3).join(', ').toLowerCase()}.`).slice(0, 400),
      interests: cat.interests.slice(0, Math.max(3, depth)),
      angles: [...cat.pains.slice(0, Math.ceil(depth / 2)), ...cat.desires.slice(0, Math.ceil(depth / 2))],
      category: cat.id,
      ...(cat.restricted ? { restricted: cat.restricted } : {}),
    },
  };
}

module.exports = { generateBuiltin, detectCategory, parseDescription, parseRules, fixTypos };

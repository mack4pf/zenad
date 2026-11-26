// Splits a campaign's traffic across its ads. Each ad gets its own weight (different for views,
// visits and sales, with a little variation each time), so ads never all show the same numbers.
// The parts always add up exactly to the total.
const crypto = require('crypto');

function baseWeight(id, salt) {
  const h = crypto.createHash('md5').update(String(id) + ':' + salt).digest();
  return 0.45 + (h.readUInt16BE(0) / 65535) * 1.1; // 0.45 .. 1.55, stable per ad
}

function weights(ads, salt, jitter = 0.25) {
  return ads.map((ad) => baseWeight(ad._id || ad, salt) * (1 - jitter / 2 + Math.random() * jitter));
}

// Largest-remainder split of a whole number by weights.
function splitInt(total, w) {
  total = Math.max(0, Math.round(total || 0));
  if (!w.length) return [];
  const sum = w.reduce((a, b) => a + b, 0) || 1;
  const raw = w.map((x) => (total * x) / sum);
  const out = raw.map(Math.floor);
  let left = total - out.reduce((a, b) => a + b, 0);
  raw.map((x, i) => [x - Math.floor(x), i]).sort((a, b) => b[0] - a[0]).forEach(([, i]) => { if (left > 0) { out[i] += 1; left -= 1; } });
  return out;
}

// { views, visits, sales } -> one { views, visits, sales } per ad. Visits never exceed an ad's views,
// and sales never exceed its visits.
function splitTraffic(ads, { views = 0, visits = 0, sales = 0 }) {
  const v = splitInt(views, weights(ads, 'views'));
  const c = splitInt(visits, weights(ads, 'visits'));
  const s = splitInt(sales, weights(ads, 'sales'));
  // keep each ad sensible (visits <= views, sales <= visits) by moving any excess to other ads
  const fix = (top, low) => {
    let extra = 0;
    low.forEach((x, i) => { if (x > top[i]) { extra += x - top[i]; low[i] = top[i]; } });
    for (let i = 0; extra > 0 && i < low.length * 2; i++) {
      const k = i % low.length; const room = top[k] - low[k];
      if (room > 0) { const m = Math.min(room, extra); low[k] += m; extra -= m; }
    }
  };
  fix(v, c); fix(c, s);
  return ads.map((_, i) => ({ views: v[i] || 0, visits: c[i] || 0, sales: s[i] || 0 }));
}

module.exports = { splitTraffic, splitInt, weights };

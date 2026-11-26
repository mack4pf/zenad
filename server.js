require('./src/asyncErrors');
const fsLog = require('fs');
const pathLog = require('path');
// Server errors are also written to logs/errors.log so they can be checked later.
function logError(where, err) {
  const line = `[${new Date().toISOString()}] ${where}: ${err && err.stack ? err.stack : err}\n`;
  console.error(line.trim());
  try { fsLog.mkdirSync(pathLog.join(__dirname, 'logs'), { recursive: true }); fsLog.appendFileSync(pathLog.join(__dirname, 'logs', 'errors.log'), line); } catch { /* ignore */ }
}
const path = require('path');
const express = require('express');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');
const rateLimit = require('express-rate-limit');
const mongoose = require('mongoose');
const { config, assertConfig } = require('./src/config');
const { requireCsrfHeader } = require('./src/middleware/auth');
const optimizer = require('./src/optimizer');

function buildApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(helmet({
    contentSecurityPolicy: { directives: {
      defaultSrc: ["'self'"], scriptSrc: ["'self'"], styleSrc: ["'self'"],
      imgSrc: ["'self'", 'data:'], connectSrc: ["'self'"], objectSrc: ["'none'"], frameAncestors: ["'none'"],
    } },
  }));
  // Public API for partner platforms (API-key auth, no cookies).
  app.use('/api/v1', express.json({ limit: '100kb' }), require('./src/routes/v1'));

  app.use(express.json({ limit: '50kb' }));
  app.use(cookieParser());

  app.use('/api', rateLimit({ windowMs: 15 * 60 * 1000, limit: 300 }));
  app.use('/api/auth', rateLimit({ windowMs: 15 * 60 * 1000, limit: 30 }));
  app.use('/api', requireCsrfHeader);

  app.get('/api/health', (req, res) => res.json({ ok: true, version: '2026-11-26.practice-today', engine: config.aiProvider === 'anthropic' && config.anthropicKey ? 'anthropic' : 'builtin' }));

  const appUrl = (process.env.APP_URL || 'https://zenadai.online').replace(/\/$/, '');
  app.get(['/robots.txt', '/sitemap.xml', '/llms.txt'], (req, res) => {
    res.set('Cache-Control', 'public, max-age=3600, s-maxage=86400');
    if (req.path === '/robots.txt') {
      res.type('text/plain').send(`User-agent: *\nAllow: /\nDisallow: /#/admin\nDisallow: /#/dashboard\nDisallow: /api/\n\nSitemap: ${appUrl}/sitemap.xml\n`);
      return;
    }
    if (req.path === '/llms.txt') {
      res.type('text/plain').send(`# Zenad AI\n\n> Zenad AI creates, targets, reviews, and optimizes video ad campaigns.\n\n- Website: ${appUrl}\n- How it works: ${appUrl}/how\n- Features: ${appUrl}/features\n- Pricing: ${appUrl}/pricing\n- Payments: ${appUrl}/payments\n- About: ${appUrl}/about\n- Support: ${appUrl}/support\n`);
      return;
    }
    const pages = ['', '/how', '/features', '/pricing', '/payments', '/about', '/privacy', '/terms', '/support'];
    const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${pages.map((page) => `\n  <url><loc>${appUrl}${page}</loc><changefreq>${page === '' ? 'weekly' : 'monthly'}</changefreq><priority>${page === '' ? '1.0' : '0.7'}</priority></url>`).join('')}\n</urlset>`;
    res.type('application/xml').send(xml);
  });
  app.use('/api/auth', require('./src/routes/auth'));
  app.use('/api/campaigns', require('./src/routes/campaigns'));
  app.use('/api/analytics', require('./src/routes/analytics'));
  app.use('/api/keys', require('./src/routes/keys'));
  app.use('/api/assets', require('./src/routes/assets'));
  app.get('/api/ad-images/:name', require('./src/ai/images').serve); // ad preview images drawn by Grok
  app.use('/api/billing', require('./src/routes/billing'));
  app.use('/api/admin', require('./src/routes/admin'));
  app.use('/api/support', require('./src/routes/support'));
  app.use('/api', (req, res) => res.status(404).json({ error: 'Not found.' }));

  app.use(express.static(path.join(__dirname, 'public'), {
    extensions: ['html'],
    setHeaders(res, filePath) {
      if (/\/public\/(brand|logos|js|css)\//.test(filePath)) res.set('Cache-Control', 'public, max-age=86400, s-maxage=604800, immutable');
    },
  }));
  app.get(['/how', '/features', '/pricing', '/payments', '/about', '/privacy', '/terms', '/support'], (req, res) => {
    res.set('Cache-Control', 'public, max-age=300, s-maxage=3600');
    res.sendFile(path.join(__dirname, 'public', 'index.html'));
  });
  app.get('*', (req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));

  // Generic errors only: never expose stack traces or internals.
  app.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
    logError(`${req.method} ${req.originalUrl}`, err);
    res.status(500).json({ error: 'Something went wrong. Please try again.' });
  });
  return app;
}

// Fail loudly if the port is taken: silently moving to another port made the browser keep
// talking to an old copy of the app.
function listen(app, port) {
  return new Promise((resolve, reject) => {
    const srv = app.listen(port, () => resolve(srv));
    srv.on('error', (err) => {
      if (err.code === 'EADDRINUSE') {
        console.error(`\nPort ${port} is already in use, probably by an older copy of Zenad AI that is still running.`);
        console.error('Fix (Windows PowerShell):   taskkill /F /IM node.exe     then run:  npm run dev\n');
        process.exit(1);
      }
      reject(err);
    });
  });
}

// Never let one failed request or background job take the whole server down.
process.on('unhandledRejection', (err) => logError('unhandled (server keeps running)', err));

function explainMongoError(e) {
  const m = String(e && e.message || e);
  if (/bad auth|Authentication failed/i.test(m)) return 'MongoDB rejected the username or password in MONGODB_URI (.env).';
  if (/querySrv|ENOTFOUND|getaddrinfo/i.test(m)) return 'Could not find the MongoDB server. Check the cluster address in MONGODB_URI and your internet connection.';
  if (/whitelist|not authorized|ReplicaSetNoPrimary|Server selection timed out|timed out/i.test(m)) return 'Could not reach MongoDB in time. In MongoDB Atlas, open Network Access and allow your current IP address.';
  return m;
}

async function main() {
  assertConfig();
  try {
    await mongoose.connect(config.mongoUri, { serverSelectionTimeoutMS: 15000 });
  } catch (e) {
    console.error('\nCould not connect to MongoDB: ' + explainMongoError(e) + '\n');
    process.exit(1);
  }
  console.log('Connected to MongoDB.');
  await require('./src/seed').ensureAdmin().catch((e) => logError('admin setup', e));
  require('./src/repairs').rebalanceEvenSplits().catch((e) => logError('traffic re-split', e));
  mongoose.connection.on('disconnected', () => console.error('Lost connection to MongoDB. Retrying...'));
  mongoose.connection.on('reconnected', () => console.log('Reconnected to MongoDB.'));
  // Remove any sample numbers saved by an earlier test version. Only real delivery data is kept.
  const purged = await mongoose.connection.collection('metrics').deleteMany({ simulated: true }).catch(() => ({ deletedCount: 0 }));
  if (purged.deletedCount) console.log(`Removed ${purged.deletedCount} old sample analytics rows.`);
  const port = config.port;
  await listen(buildApp(), port);
  console.log(`Zenad AI running on http://localhost:${port} (ad engine: ${config.aiProvider === 'anthropic' && config.anthropicKey ? 'anthropic' : 'built-in, no API key needed'})`);
  optimizer.start();
  require('./src/traffic').start(); // admin traffic automations (checks every 30 seconds)
  require('./src/credit').start(); // ad spend from ad credit, every minute
  require('./src/noTraffic').start(); // emails the admin every 6 hours about live campaigns with no traffic for a day
}

if (require.main === module) main().catch((e) => { console.error(e.message); process.exit(1); });

module.exports = { buildApp };

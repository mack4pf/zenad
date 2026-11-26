const jwt = require('jsonwebtoken');
const { config } = require('../config');
const { User } = require('../models');

const COOKIE = 'zenad_session';

function setSession(res, userId) {
  const token = jwt.sign({ sub: String(userId) }, config.jwtSecret, { expiresIn: '7d' });
  res.cookie(COOKIE, token, { httpOnly: true, sameSite: 'strict', secure: config.isProd, maxAge: 7 * 24 * 3600 * 1000 });
}
function clearSession(res) { res.clearCookie(COOKIE); }

async function requireAuth(req, res, next) {
  try {
    const token = req.cookies[COOKIE];
    if (!token) return res.status(401).json({ error: 'Please log in.' });
    const { sub } = jwt.verify(token, config.jwtSecret);
    const user = await User.findById(sub);
    if (!user) return res.status(401).json({ error: 'Please log in.' });
    req.user = user;
    next();
  } catch {
    res.status(401).json({ error: 'Please log in.' });
  }
}

// CSRF defence on top of SameSite=strict: state-changing calls must carry a custom header.
function requireCsrfHeader(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  if (req.get('X-Zenad') !== '1') return res.status(403).json({ error: 'Blocked request.' });
  next();
}

module.exports = { requireAuth, requireCsrfHeader, setSession, clearSession };

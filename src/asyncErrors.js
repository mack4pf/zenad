// Express 4 does not catch errors thrown in async route handlers; forward them to the error handler.
const Layer = require('express/lib/router/layer');
const original = Layer.prototype.handle_request;
Layer.prototype.handle_request = function handle(req, res, next) {
  if (this.handle.length > 3) return original.call(this, req, res, next);
  try {
    const out = this.handle(req, res, next);
    if (out && typeof out.catch === 'function') out.catch(next);
  } catch (err) { next(err); }
};

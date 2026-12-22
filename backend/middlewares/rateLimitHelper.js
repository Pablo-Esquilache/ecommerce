const rateLimit = require('express-rate-limit');

/**
 * Extrae la IP real del cliente en entornos serverless (Netlify Functions / proxies)
 * evitando ValidationError (ERR_ERL_UNDEFINED_IP_ADDRESS) cuando req.ip es undefined.
 */
function getClientIp(req) {
  const nfIp = req.headers && req.headers['x-nf-client-connection-ip'];
  if (nfIp) return String(nfIp).trim();

  if (req.ip) return String(req.ip).trim();

  const forwarded = req.headers && req.headers['x-forwarded-for'];
  if (forwarded) return String(forwarded).split(',')[0].trim();

  return (req.socket && req.socket.remoteAddress) || 'unknown';
}

function createRateLimiter(options) {
  return rateLimit({
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req) => getClientIp(req),
    validate: false,
    ...options
  });
}

module.exports = { createRateLimiter, getClientIp };

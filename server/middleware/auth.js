import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import { JWT_SECRET, JWT_EXPIRES_IN } from '../config.js';

// Issues a token whose payload holds ONLY the role, plus sub (user id), iat and exp
export function signToken(user) {
  return jwt.sign({ role: user.role }, JWT_SECRET, {
    algorithm: 'HS256',
    subject: user.id,         // -> "sub"
    expiresIn: JWT_EXPIRES_IN, // -> "exp" (default 1h): a token must always expire
  });
}

// Every client-side failure gets the SAME generic 401 with a WWW-Authenticate header
function deny(res) {
  return res
    .status(401)
    .set('WWW-Authenticate', 'Bearer')
    .json({ error: 'Authentication required' });
}

// Reads "Authorization: Bearer <token>", verifies it, loads the user and sets req.user
export async function requireAuth(req, res, next) {
  const [type, token] = (req.get('Authorization') ?? '').split(' ');
  if (type !== 'Bearer' || !token) {
    return deny(res); // no header, or not "Bearer <token>"
  }

  let payload;
  try {
    // algorithms pinned: the server decides how tokens must be signed, not the token
    payload = jwt.verify(token, JWT_SECRET, { algorithms: ['HS256'] });
  } catch (err) {
    // TokenExpiredError and NotBeforeError are subclasses of JsonWebTokenError
    if (err instanceof jwt.JsonWebTokenError) {
      return deny(res); // malformed, tampered or expired
    }
    return next(err);
  }

  // A database error here is NOT the client's fault: it must become a 500, not a 401
  try {
    const user = await User.findById(payload.sub);
    if (!user) {
      return deny(res); // valid token, but the user no longer exists
    }
    req.user = user;
    next();
  } catch (err) {
    next(err);
  }
}

// A function that RETURNS a middleware; must run after requireAuth (it reads req.user)
export function requireRole(...roles) {
  return (req, res, next) => {
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({ error: 'Only an administrator may do this' });
    }
    next();
  };
}
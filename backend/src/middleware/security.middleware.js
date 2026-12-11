const { HttpError } = require("../lib/compat");
const { verifyAccessToken } = require("../lib/jwt");

const TOKEN_URL = "/api/auth/login";

const requireBearerToken = (req, _res, next) => {
  const authorization = req.get("authorization");
  if (!authorization) return next(new HttpError(401, "Token missing"));

  const parts = authorization.split(" ");
  if (parts.length !== 2 || parts[0].toLowerCase() !== "bearer" || !parts[1]) {
    return next(new HttpError(401, "Invalid auth header"));
  }

  try {
    req.tokenPayload = verifyAccessToken(parts[1]);
    next();
  } catch {
    next(new HttpError(401, "Invalid token"));
  }
};

module.exports = { TOKEN_URL, requireBearerToken };

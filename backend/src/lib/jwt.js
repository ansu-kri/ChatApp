const jwt = require("jsonwebtoken");

const ALGORITHM = "HS256";
const TOKEN_LIFETIME_SECONDS = 7 * 24 * 60 * 60;

const jwtSecret = () => {
  const secret = process.env.FASTAPI_JWT_SECRET || process.env.JWT_SECRET;
  if (!secret) throw new Error("FASTAPI_JWT_SECRET or JWT_SECRET is required");
  return secret;
};

const createAccessToken = (payload) =>
  jwt.sign(
    {
      ...payload,
      exp: Math.floor(Date.now() / 1000) + TOKEN_LIFETIME_SECONDS,
    },
    jwtSecret(),
    { algorithm: ALGORITHM, noTimestamp: true },
  );

const createLegacyAccessToken = (payload) =>
  jwt.sign(payload, jwtSecret(), {
    algorithm: ALGORITHM,
    expiresIn: `${TOKEN_LIFETIME_SECONDS}s`,
  });

const verifyAccessToken = (token) =>
  jwt.verify(token, jwtSecret(), { algorithms: [ALGORITHM] });

module.exports = {
  ALGORITHM,
  TOKEN_LIFETIME_SECONDS,
  jwtSecret,
  createAccessToken,
  createLegacyAccessToken,
  verifyAccessToken,
};

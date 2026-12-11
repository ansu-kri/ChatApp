const test = require("node:test");
const assert = require("node:assert/strict");
const {
  ALGORITHM,
  TOKEN_LIFETIME_SECONDS,
  createAccessToken,
  verifyAccessToken,
} = require("../src/lib/jwt");
const { requireBearerToken } = require("../src/middleware/security.middleware");

const originalSecret = process.env.FASTAPI_JWT_SECRET;
process.env.FASTAPI_JWT_SECRET = "test-only-signing-key";

test("JWT access tokens preserve payload and expire after seven days", () => {
  const before = Math.floor(Date.now() / 1000);
  const token = createAccessToken({ user_id: "abc123", email: "user@example.com" });
  const decoded = verifyAccessToken(token);
  const after = Math.floor(Date.now() / 1000);

  assert.equal(decoded.user_id, "abc123");
  assert.equal(decoded.email, "user@example.com");
  assert.ok(decoded.exp >= before + TOKEN_LIFETIME_SECONDS);
  assert.ok(decoded.exp <= after + TOKEN_LIFETIME_SECONDS);
  assert.equal(ALGORITHM, "HS256");
});

test("bearer security middleware attaches verified claims", () => {
  const token = createAccessToken({ user_id: "abc123" });
  const req = { get: (name) => name === "authorization" ? `Bearer ${token}` : undefined };
  let error;
  const next = (value) => { error = value; };

  requireBearerToken(req, {}, next);

  assert.equal(error, undefined);
  assert.equal(req.tokenPayload.user_id, "abc123");
});

test("bearer security middleware rejects missing and invalid credentials", () => {
  for (const [authorization, expected] of [
    [undefined, "Token missing"],
    ["Basic token", "Invalid auth header"],
    ["Bearer invalid", "Invalid token"],
  ]) {
    const req = { get: () => authorization };
    let error;
    requireBearerToken(req, {}, (value) => { error = value; });
    assert.equal(error.detail, expected);
    assert.equal(error.status, 401);
  }
});

test.after(() => {
  if (originalSecret === undefined) delete process.env.FASTAPI_JWT_SECRET;
  else process.env.FASTAPI_JWT_SECRET = originalSecret;
});

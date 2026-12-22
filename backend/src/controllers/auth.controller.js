const bcrypt = require("bcryptjs");
const User = require("../models/User");
const {
  HttpError,
  collection,
  objectId,
  createToken,
  iso,
} = require("../lib/compat");
const { createLegacyAccessToken } = require("../lib/jwt");

const signup = async (req, res) => {
  const body = req.body || {};
  const fullName =
    typeof body.fullName === "string"
      ? body.fullName.trim()
      : typeof body.name === "string"
        ? body.name.trim()
        : "";
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const { password } = body;

  if (!fullName || !email || typeof password !== "string" || !password) {
    throw new HttpError(400, "Full name, email, and password are required");
  }
  if (fullName.length < 2) throw new HttpError(400, "Name must be at least 2 characters");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new HttpError(400, "Invalid email format");
  }
  if (password.length < 6) throw new HttpError(400, "Password must be at least 6 characters");
  if (await collection("users").findOne({ email })) {
    throw new HttpError(409, "Email already exists");
  }

  const result = await collection("users").insertOne({
    fullName,
    name: fullName,
    email,
    password: await bcrypt.hash(password, 12),
    createdAt: new Date(),
    avatar: "",
  });
  res.status(201).json({
    message: "User created",
    access_token: createToken({ user_id: String(result.insertedId), email }),
    token_type: "bearer",
    user: { id: String(result.insertedId), name: fullName, fullName, email },
  });
};
const login = async (req, res) => {
  const isFormRequest = req.is("application/x-www-form-urlencoded");
  const email = (isFormRequest ? req.body.username : req.body.email)?.trim().toLowerCase();
  const password = req.body.password;
  if (!email || !password) {
    if (isFormRequest) throw new HttpError(422, "Invalid login request");
    return res.status(400).json({ message: "All fields are required" });
  }

  const user = await collection("users").findOne({ email });
  if (!user) {
    if (isFormRequest) throw new HttpError(400, "Invalid email");
    return res.status(400).json({ message: "Invalid credentitals" });
  }
  if (!(await bcrypt.compare(password, user.password))) {
    if (isFormRequest) throw new HttpError(400, "Invalid password");
    return res.status(400).json({ message: "Invalid credentitals" });
  }

  const now = new Date();
  await collection("users").updateOne(
    { _id: user._id },
    { $set: { lastSeen: now } },
  );
  if (!isFormRequest) {
    const token = createLegacyAccessToken({
      user_id: String(user._id),
      email: user.email,
    });
    return res.json({
      message: "Login successful",
      token,
      user: { _id: String(user._id), fullName: user.fullName || user.name },
    });
  }

  res.json({
    access_token: createToken({
      user_id: String(user._id),
      email: user.email,
    }),
    token_type: "bearer",
    user: {
      id: String(user._id),
      name: user.name,
      createdAt: user.createdAt ? iso(user.createdAt) : null,
    },
  });
};

const logout = async (req, res) => {
  const userId = objectId(req.tokenPayload.user_id);
  await collection("users").updateOne(
    { _id: userId },
    { $set: { isOnline: false, lastSeen: new Date() } },
  );
  res.json({ message: "Logged out successfully" });
};

module.exports = { signup, login, logout };

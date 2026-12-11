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
  const { name, email, password } = body;
  if (typeof name !== "string" && typeof body.fullName === "string") {
    if (!body.fullName || !email || !password) {
      return res.status(400).json({ message: "All fileds are required" });
    }
    if (password.length < 6) {
      return res.status(400).json({ message: "Password must be 6 characters" });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ message: "Invalid email format" });
    }
    if (await User.findOne({ email })) {
      return res.status(400).json({ message: "email already exists" });
    }
    const savedUser = await User.create({
      fullName: body.fullName,
      email,
      password: await bcrypt.hash(password, 10),
    });
    return res.status(201).json({
      _id: String(savedUser._id),
      fullName: savedUser.fullName,
      email: savedUser.email,
    });
  }
  if (typeof name !== "string" || typeof email !== "string" || typeof password !== "string") {
    throw new HttpError(422, "Invalid signup request");
  }
  if (await collection("users").findOne({ email })) {
    throw new HttpError(400, "Email already exists");
  }

  await collection("users").insertOne({
    name,
    email,
    password: await bcrypt.hash(password, 12),
    createdAt: new Date(),
    avatar: "",
  });
  res.json({ message: "User Created" });
};

const login = async (req, res) => {
  const isFormRequest = req.is("application/x-www-form-urlencoded");
  const email = isFormRequest ? req.body.username : req.body.email;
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
    const token = createLegacyAccessToken({ userId: String(user._id) });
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

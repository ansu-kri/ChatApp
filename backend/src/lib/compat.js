const mongoose = require("mongoose");
const {
  jwtSecret,
  createAccessToken,
  verifyAccessToken,
} = require("./jwt");

class HttpError extends Error {
  constructor(status, detail) {
    super(detail);
    this.status = status;
    this.detail = detail;
  }
}

const database = () => {
  if (!mongoose.connection.db) {
    throw new Error("MongoDB is not connected");
  }
  return mongoose.connection.db;
};

const collection = (name) => database().collection(name);

const objectId = (value, label = "id") => {
  if (typeof value !== "string" || !/^[a-f\d]{24}$/i.test(value)) {
    throw new HttpError(400, `Invalid ${label}`);
  }
  return new mongoose.Types.ObjectId(value);
};

const iso = (value, useZulu = false) => {
  if (!(value instanceof Date)) return null;
  return value
    .toISOString()
    .replace(/\.(\d{3})Z$/, (_match, milliseconds) =>
      `.${milliseconds}000${useZulu ? "Z" : "+00:00"}`,
    );
};

const asyncRoute = (handler) => (req, res, next) => {
  Promise.resolve(handler(req, res, next)).catch(next);
};

module.exports = {
  HttpError,
  collection,
  objectId,
  jwtSecret,
  createToken: createAccessToken,
  verifyToken: verifyAccessToken,
  iso,
  asyncRoute,
};

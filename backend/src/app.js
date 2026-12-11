const express = require('express');
const cors = require("cors");
const messageRoutes = require('./routes/message.route.js');
const fastApiAuthRoutes = require("./routes/auth.route");
const fastApiUserRoutes = require("./routes/user.route");
const fastApiMessageRoutes = require("./routes/message.route");
const fastApiGroupRoutes = require("./routes/group.route");
const fastApiNotificationRoutes = require("./routes/notification.route");
const fastApiCallRoutes = require("./routes/call.route");
const fastApiUploadRoutes = require("./routes/upload.route");
const { HttpError, collection } = require("./lib/compat");

const app = express();

const allowedOrigins = new Set([
  "http://localhost:5173",
  "http://localhost:3000",
  "https://whats-app-clone-322k.vercel.app",
  "https://whats-app-clone-gules-six.vercel.app",
  process.env.FRONTEND_URL,
  process.env.CLIENT_URL,
].filter(Boolean));

app.use(
  cors({
    origin: function (origin, callback) {
      if (!origin) return callback(null, true);
      if (allowedOrigins.has(origin)) return callback(null, true);
      return callback(new Error("Not allowed by CORS"));
    },
    credentials: true,
  })
);

app.use(express.json());
app.use(express.urlencoded({ extended: false }));

app.use("/api/auth", fastApiAuthRoutes);
app.use("/api/user", fastApiUserRoutes);
app.use("/api/messages", fastApiMessageRoutes);
app.use("/api/group", fastApiGroupRoutes);
app.use("/api/notifications", fastApiNotificationRoutes);
app.use("/api/calls", fastApiCallRoutes);
app.use("/api/upload", fastApiUploadRoutes);

// Keep the pre-existing Node message endpoint available alongside the FastAPI contract.
app.use("/api/message", messageRoutes);

app.get("/health", (_req, res) => {
  res.json({ status: "ok" });
});

app.get("/", async (_req, res, next) => {
  try {
    await collection("test").insertOne({ message: "mongodb connected" });
    res.json({ message: "MongoDB Connected" });
  } catch (error) {
    next(error);
  }
});

app.use((_req, res) => {
  res.status(404).json({ detail: "Not Found" });
});

app.use((error, _req, res, _next) => {
  if (error instanceof HttpError) {
    return res.status(error.status).json({ detail: error.detail });
  }
  if (error instanceof Error && error.name === "MulterError") {
    const status = error.code === "LIMIT_FILE_SIZE" ? 413 : 400;
    const detail =
      status === 413
        ? "File must be smaller than 25 MB"
        : "Invalid upload request";
    return res.status(status).json({ detail });
  }
  if (error instanceof SyntaxError && error.status === 400) {
    return res.status(400).json({ detail: "Invalid request body" });
  }
  console.error("Request failed:", error);
  res.status(500).json({ detail: "Internal Server Error" });
});

module.exports = app;

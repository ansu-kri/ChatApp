require("dotenv").config();   // must be first

const http = require("http");
const connectDB = require("./src/lib/db");
const app = require("./src/app");
const { attachFastApiWebSockets } = require("./src/websocket/websocket");
const { collection, jwtSecret } = require("./src/lib/compat");

const PORT = Number(process.env.PORT || 8000);

const start = async () => {
  jwtSecret();
  await connectDB();
  await Promise.all([
    collection("notifications").createIndex(
      { userId: 1, eventId: 1 },
      { unique: true },
    ),
    collection("calls").createIndex({ callerId: 1, createdAt: -1 }),
    collection("calls").createIndex({ receiverId: 1, createdAt: -1 }),
  ]);

  const server = http.createServer(app);
  attachFastApiWebSockets(server);
  server.listen(PORT, "0.0.0.0", () => {
    console.log(`Server is running on port ${PORT}`);
  });

  const shutdown = () => {
    server.close(async () => {
      const mongoose = require("mongoose");
      await mongoose.disconnect();
    });
  };
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
};

start().catch((error) => {
  console.error("Server startup failed:", error.message);
  process.exitCode = 1;
});

const { ObjectId } = require("mongoose").Types;
const { collection, iso } = require("../lib/compat");
const { manager } = require("./socket-manager");

const createNotification = async (
  recipientId,
  senderId,
  eventId,
  message,
  conversationType,
  conversationId,
  type = "message",
) => {
  const sender = await collection("users").findOne(
    { _id: new ObjectId(senderId) },
    { projection: { name: 1, avatar: 1 } },
  );
  const now = new Date();
  const document = {
    userId: recipientId,
    eventId,
    type,
    senderId,
    senderName: sender?.name || "Someone",
    senderAvatar: sender?.avatar || "",
    message,
    conversationType,
    conversationId,
    read: false,
    createdAt: now,
  };
  const result = await collection("notifications").updateOne(
    { userId: recipientId, eventId },
    { $setOnInsert: document },
    { upsert: true },
  );
  if (!result.upsertedId) return null;

  const notification = {
    id: String(result.upsertedId),
    type,
    eventId,
    senderId,
    senderName: document.senderName,
    senderAvatar: document.senderAvatar,
    message,
    conversationType,
    conversationId,
    read: false,
    createdAt: iso(now, true),
  };
  manager.sendUser(recipientId, { type: "notification", notification });
  return notification;
};

module.exports = { createNotification };

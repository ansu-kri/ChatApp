const {
  HttpError,
  collection,
  objectId,
  iso,
} = require("../lib/compat");

const markAllRead = async (req, res) => {
  const userId = req.tokenPayload.user_id;
  if (!userId) throw new HttpError(401, "Invalid user session");
  const result = await collection("messages").updateMany(
    { receiverId: userId, seen: { $ne: true } },
    { $set: { seen: true, status: "seen" } },
  );
  res.json({ updated: result.modifiedCount });
};

const startConversation = async (req, res) => {
  const userId = req.tokenPayload.user_id;
  const otherUserId = req.body?.userId;
  if (!otherUserId || otherUserId === userId) {
    throw new HttpError(400, "Choose another user to start a conversation");
  }
  const otherObjectId = objectId(otherUserId, "user id");
  const otherUser = await collection("users").findOne({ _id: otherObjectId });
  if (!otherUser) throw new HttpError(404, "User not found");
  const participantIds = [userId, otherUserId].sort();
  const conversationId = participantIds.join(":");
  const existingConversation = await collection("direct_conversations").findOne({
    $or: [
      { _id: conversationId },
      { participants: { $all: participantIds } },
    ],
  });
  try {
    if (!existingConversation) {
      await collection("direct_conversations").updateOne(
        { _id: conversationId },
        { $setOnInsert: { participants: participantIds, createdAt: new Date() } },
        { upsert: true },
      );
    }
  } catch (error) {
    if (error.code !== 11000) throw error;
  }
  res.json({
    id: conversationId,
    user: {
      id: String(otherUser._id),
      name: otherUser.name || otherUser.fullName || "",
      email: otherUser.email || "",
      avatar: otherUser.avatar || otherUser.profilePic || "",
      lastSeen: iso(otherUser.lastSeen, true),
    },
  });
};
const getConversation = async (req, res) => {
  const { senderId, receiverId } = req.params;
  const userId = req.tokenPayload.user_id;
  if (senderId === receiverId || ![senderId, receiverId].includes(userId)) {
    throw new HttpError(403, "You cannot access this conversation");
  }
  const cursor = collection("messages")
    .find({
      $or: [
        { senderId, receiverId },
        { senderId: receiverId, receiverId: senderId },
      ],
    })
    .sort({ createdAt: 1 });
  const messages = [];
  for await (const doc of cursor) {
    messages.push({
      id: String(doc._id),
      senderId: doc.senderId,
      receiverId: doc.receiverId,
      message: doc.message || "",
      attachmentUrl: doc.attachmentUrl || doc.image || null,
      mediaType: doc.mediaType || (doc.image ? "image/jpeg" : null),
      fileName: doc.fileName || null,
      mediaPublicId: doc.mediaPublicId || null,
      mediaResourceType: doc.mediaResourceType || null,
      voiceMessage: Boolean(doc.voiceMessage),
      durationSeconds: doc.durationSeconds ?? null,
      createdAt: iso(doc.createdAt, true),
      status: doc.status || "sent",
      edited: Boolean(doc.edited),
      deleted: Boolean(doc.deleted),
      seen: Boolean(doc.seen),
    });
  }
  res.json(messages);
};

const editMessage = async (req, res) => {
  const id = objectId(req.params.message_id, "message id");
  const message = req.body?.message;
  if (typeof message !== "string") {
    throw new HttpError(422, "Invalid message request");
  }
  const existing = await collection("messages").findOne({ _id: id });
  if (!existing) throw new HttpError(404, "Message not found");
  if (existing.senderId !== req.tokenPayload.user_id) {
    throw new HttpError(403, "You cannot modify this message");
  }
  await collection("messages").updateOne(
    { _id: id },
    { $set: { message, edited: true } },
  );
  res.json({ id: req.params.message_id, message, edited: true });
};

const deleteMessage = async (req, res) => {
  const id = objectId(req.params.message_id, "message id");
  const existing = await collection("messages").findOne({ _id: id });
  if (!existing) throw new HttpError(404, "Message not found");
  if (existing.senderId !== req.tokenPayload.user_id) {
    throw new HttpError(403, "You cannot modify this message");
  }
  await collection("messages").updateOne(
    { _id: id },
    { $set: { deleted: true, message: "" } },
  );
  res.json({ id: req.params.message_id, deleted: true });
};

module.exports = { markAllRead, startConversation, getConversation, editMessage, deleteMessage };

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

const getConversation = async (req, res) => {
  const { senderId, receiverId } = req.params;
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
  await collection("messages").updateOne(
    { _id: id },
    { $set: { deleted: true, message: "" } },
  );
  res.json({ id: req.params.message_id, deleted: true });
};

module.exports = { markAllRead, getConversation, editMessage, deleteMessage };

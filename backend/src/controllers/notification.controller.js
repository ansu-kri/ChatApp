const {
  HttpError,
  collection,
  objectId,
  iso,
} = require("../lib/compat");

const serialize = (notification) => ({
  id: String(notification._id),
  type: notification.type || "activity",
  eventId: notification.eventId || "",
  senderId: notification.senderId || "",
  senderName: notification.senderName || "Someone",
  senderAvatar: notification.senderAvatar || "",
  message: notification.message || "",
  conversationType: notification.conversationType || "private",
  conversationId: notification.conversationId || "",
  read: Boolean(notification.read),
  createdAt: iso(notification.createdAt, true),
});

const list = async (req, res) => {
  const notifications = await collection("notifications")
    .find({ userId: req.tokenPayload.user_id })
    .sort({ createdAt: -1 })
    .limit(100)
    .toArray();
  res.json(notifications.map(serialize));
};

const markAllRead = async (req, res) => {
  const result = await collection("notifications").updateMany(
    { userId: req.tokenPayload.user_id, read: { $ne: true } },
    { $set: { read: true } },
  );
  res.json({ updated: result.modifiedCount });
};

const clear = async (req, res) => {
  const result = await collection("notifications").deleteMany({
    userId: req.tokenPayload.user_id,
  });
  res.json({ deleted: result.deletedCount });
};

const markRead = async (req, res) => {
  const id = objectId(req.params.notification_id, "notification id");
  const result = await collection("notifications").updateOne(
    { _id: id, userId: req.tokenPayload.user_id },
    { $set: { read: true } },
  );
  if (!result.matchedCount) throw new HttpError(404, "Notification not found");
  res.json({ id: req.params.notification_id, read: true });
};

module.exports = { list, markAllRead, clear, markRead };

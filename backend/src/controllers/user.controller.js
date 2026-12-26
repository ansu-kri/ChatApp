const {
  HttpError,
  collection,
  objectId,
  iso,
} = require("../lib/compat");

const currentUserObjectId = (req) => {
  try {
    return objectId(req.tokenPayload.user_id);
  } catch {
    throw new HttpError(401, "Invalid user session");
  }
};

const serializeUser = (user) => ({
  id: String(user._id),
  name: user.name || user.fullName || "",
  email: user.email || "",
  phone: user.phone || user.phoneNumber || "",
  avatar: user.avatar || user.profilePic || "",
  createdAt: iso(user.createdAt),
  lastSeen: iso(user.lastSeen, true),
  isOnline: Boolean(user.isOnline),
});

const getMe = async (req, res) => {
  const user = await collection("users").findOne({
    _id: currentUserObjectId(req),
  });
  if (!user) throw new HttpError(404, "User not found");
  res.json(serializeUser(user));
};

const updateMe = async (req, res) => {
  const userId = currentUserObjectId(req);
  const { name, email, avatar } = req.body || {};
  if (
    typeof name !== "string" ||
    name.length < 1 ||
    name.length > 100 ||
    typeof email !== "string" ||
    email.length < 3 ||
    email.length > 254 ||
    (avatar != null && typeof avatar !== "string")
  ) {
    throw new HttpError(422, "Invalid profile request");
  }
  const cleanName = name.trim();
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanName) throw new HttpError(422, "Name cannot be empty");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    throw new HttpError(422, "Enter a valid email address");
  }
  if (
    await collection("users").findOne({
      email: cleanEmail,
      _id: { $ne: userId },
    })
  ) {
    throw new HttpError(409, "Email address is already in use");
  }

  const avatarUrl = avatar || "";
  if (avatarUrl) {
    const mediaId = avatarUrl.split("/").pop();
    const upload = await collection("uploads").findOne({
      _id: mediaId,
      ownerId: String(userId),
      purpose: "profile-avatar",
    });
    if (!upload) {
      throw new HttpError(403, "Profile image does not belong to this account");
    }
  }

  await collection("users").updateOne(
    { _id: userId },
    { $set: { name: cleanName, email: cleanEmail, avatar: avatarUrl } },
  );
  res.json(
    serializeUser(await collection("users").findOne({ _id: userId })),
  );
};

const listUsers = async (req, res) => {
  const userId = currentUserObjectId(req);
  const userIdString = String(userId);
  const unreadCounts = new Map();
  const unread = collection("messages").aggregate([
    { $match: { receiverId: userIdString, seen: { $ne: true } } },
    { $group: { _id: "$senderId", count: { $sum: 1 } } },
  ]);
  for await (const item of unread) unreadCounts.set(item._id, item.count);

  const latestMessages = new Map();
  const latest = collection("messages").aggregate([
    {
      $match: {
        $or: [{ senderId: userIdString }, { receiverId: userIdString }],
      },
    },
    {
      $addFields: {
        conversationUserId: {
          $cond: [
            { $eq: ["$senderId", userIdString] },
            "$receiverId",
            "$senderId",
          ],
        },
      },
    },
    { $sort: { createdAt: -1, _id: -1 } },
    {
      $group: {
        _id: "$conversationUserId",
        latestMessageId: { $first: { $toString: "$_id" } },
        latestMessage: { $first: "$message" },
        latestMessageDeleted: { $first: "$deleted" },
        latestMessageVoice: { $first: "$voiceMessage" },
        latestMessageMediaType: { $first: "$mediaType" },
        latestMessageFileName: { $first: "$fileName" },
        lastChatAt: { $first: "$createdAt" },
      },
    },
  ]);
  for await (const item of latest) {
    latestMessages.set(item._id, {
      recentMessage: item.latestMessageDeleted
        ? "This message was deleted"
        : item.latestMessageVoice || item.latestMessageMediaType?.startsWith("audio/") || /^voice-message\./i.test(item.latestMessageFileName || "")
          ? "🎤 Voice message"
          : item.latestMessage || "",
      latestMessageId: item.latestMessageId || null,
      lastChatAt: iso(item.lastChatAt, true),
    });
  }

  const users = [];
  const cursor = collection("users").find({ _id: { $ne: userId } });
  for await (const user of cursor) {
    const serialized = serializeUser(user);
    serialized.unreadCount = unreadCounts.get(serialized.id) || 0;
    Object.assign(
      serialized,
      latestMessages.get(serialized.id) || {
        recentMessage: "",
        latestMessageId: null,
        lastChatAt: null,
      },
    );
    users.push(serialized);
  }
  users.sort((left, right) =>
    (right.lastChatAt || "").localeCompare(left.lastChatAt || ""),
  );
  res.json(users);
};

const listConversations = async (req, res) => {
  await listUsers(req, {
    json: (users) => res.json(users.filter((user) => user.lastChatAt)),
  });
};
module.exports = { getMe, updateMe, listUsers, listConversations };

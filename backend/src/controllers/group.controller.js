const { ObjectId } = require("mongoose").Types;
const { HttpError, collection, objectId, iso } = require("../lib/compat");
const { manager } = require("../services/socket-manager");
const { createNotification } = require("../services/notifications.service");

const currentUserId = (req) => {
  const userId = req.tokenPayload.user_id;
  if (!userId) throw new HttpError(401, "Invalid token");
  return userId;
};

const validIdStrings = (rawIds) => {
  if (!Array.isArray(rawIds)) throw new HttpError(422, "Invalid member ids");
  const unique = [];
  const seen = new Set();
  for (const item of rawIds) {
    if (!item || seen.has(item)) continue;
    objectId(item, "member id");
    seen.add(item);
    unique.push(item);
  }
  return unique;
};

const serializeMembers = async (memberIds) => {
  const ids = memberIds
    .filter((id) => /^[a-f\d]{24}$/i.test(id))
    .map((id) => new ObjectId(id));
  if (!ids.length) return [];
  const users = await collection("users")
    .find({ _id: { $in: ids } }, { projection: { name: 1, fullName: 1, avatar: 1 } })
    .toArray();
  return users.map((user) => ({
    id: String(user._id),
    name: user.name || user.fullName || "",
    avatar: user.avatar || "",
  }));
};

const getGroup = async (groupId) => {
  const group = await collection("groups").findOne({
    _id: objectId(groupId, "group id"),
    isDeleted: { $ne: true },
  });
  if (!group) throw new HttpError(404, "Group not found");
  return group;
};

const adminIds = (group) =>
  Array.isArray(group.admins)
    ? group.admins.filter((admin) => group.members?.includes(admin))
    : group.members?.includes(group.createdBy)
      ? [group.createdBy]
      : [];

const requireMember = (group, userId) => {
  if (!group.members?.includes(userId)) {
    throw new HttpError(403, "You are not a member of this group");
  }
};

const requireAdmin = (group, userId) => {
  if (!adminIds(group).includes(userId)) {
    throw new HttpError(403, "Only group admins can perform this action");
  }
};

const serializeGroup = (group, members) => {
  const admins = adminIds(group);
  for (const member of members) member.isAdmin = admins.includes(member.id);
  return {
    id: String(group._id),
    name: group.name || "",
    groupImage: group.groupImage || "",
    createdBy: group.createdBy ?? null,
    admins,
    members,
  };
};

const serializeGroupMessage = (message) => ({
  id: String(message._id),
  senderId: message.senderId,
  senderName: message.senderName || "",
  groupId: message.groupId || message.roomId,
  message: message.message || "",
  attachmentUrl: message.attachmentUrl ?? null,
  mediaType: message.mediaType ?? null,
  fileName: message.fileName ?? null,
  mediaPublicId: message.mediaPublicId ?? null,
  mediaResourceType: message.mediaResourceType ?? null,
  voiceMessage: Boolean(message.voiceMessage),
  durationSeconds: message.durationSeconds ?? null,
  createdAt: iso(message.createdAt, true),
  edited: Boolean(message.edited),
  deleted: Boolean(message.deleted),
  status: message.status || "sent",
});

const broadcastGroupChange = async (groupId, oldMembers, group, systemEvent) => {
  const serialized = serializeGroup(
    group,
    await serializeMembers(group.members || []),
  );
  const update = { type: "group_members_updated", groupId, group: serialized };
  const event = { type: "group_system_event", groupId, ...systemEvent };
  manager.sendRoom(groupId, update);
  manager.sendRoom(groupId, event);

  const actorId = systemEvent.actorId;
  for (const userId of new Set([...oldMembers, ...(group.members || [])])) {
    manager.sendUser(userId, update);
    manager.sendUser(userId, event);
    if (userId !== actorId) {
      await createNotification(
        userId,
        actorId,
        `group_activity:${groupId}:${systemEvent.event || "activity"}:${userId}:${new Date().toISOString()}`,
        systemEvent.message || "Group activity",
        "group",
        groupId,
        "activity",
      );
    }
  }
  return serialized;
};

const create = async (req, res) => {
  const userId = currentUserId(req);
  const { name: rawName, members: rawMembers = [], groupImage, createdBy } = req.body || {};
  if (typeof rawName !== "string" || rawName.length < 1) {
    throw new HttpError(422, "Invalid group name");
  }
  if (!Array.isArray(rawMembers)) throw new HttpError(422, "Invalid member ids");
  if (groupImage != null && typeof groupImage !== "string") {
    throw new HttpError(422, "Invalid group image");
  }
  if (createdBy != null && typeof createdBy !== "string") {
    throw new HttpError(422, "Invalid createdBy");
  }
  const name = rawName.trim();
  if (!name) throw new HttpError(400, "Group name is required");
  if (createdBy && createdBy !== userId) {
    throw new HttpError(403, "createdBy must match the logged-in user");
  }
  const members = validIdStrings(rawMembers);
  if (!members.includes(userId)) members.push(userId);
  if (members.length < 2) {
    throw new HttpError(400, "A group needs at least one other member");
  }
  const users = await collection("users")
    .find({ _id: { $in: members.map((id) => new ObjectId(id)) } })
    .toArray();
  if (users.length !== members.length) {
    throw new HttpError(400, "One or more members do not exist");
  }
  const group = {
    name,
    members,
    groupImage: groupImage || "",
    createdBy: userId,
    admins: [userId],
    createdAt: new Date(),
  };
  const result = await collection("groups").insertOne(group);
  group._id = result.insertedId;
  res.json({
    groupId: String(result.insertedId),
    group: serializeGroup(group, await serializeMembers(members)),
  });
};

const listForUser = async (req, res) => {
  const userId = currentUserId(req);
  if (req.params.user_id !== userId) {
    throw new HttpError(403, "You can only fetch your own groups");
  }
  const groups = await collection("groups")
    .find({ members: userId, isDeleted: { $ne: true } })
    .toArray();
  const groupIds = groups.map((group) => String(group._id));
  const unreadCounts = new Map();
  if (groupIds.length) {
    const unread = collection("notifications").aggregate([
      {
        $match: {
          userId,
          conversationType: "group",
          conversationId: { $in: groupIds },
          read: { $ne: true },
        },
      },
      { $group: { _id: "$conversationId", count: { $sum: 1 } } },
    ]);
    for await (const item of unread) unreadCounts.set(item._id, item.count);
  }

  const result = [];
  for (const group of groups) {
    const groupId = String(group._id);
    const latestMessage = await collection("group_messages")
      .find({ $or: [{ groupId }, { roomId: groupId }] })
      .sort({ createdAt: -1, _id: -1 })
      .limit(1)
      .next();
    result.push({
      ...serializeGroup(group, await serializeMembers(group.members || [])),
      lastMessage: latestMessage?.deleted
        ? "This message was deleted"
        : latestMessage?.voiceMessage || latestMessage?.mediaType?.startsWith("audio/") || /^voice-message\./i.test(latestMessage?.fileName || "")
          ? "\uD83C\uDFA4 Voice message"
          : latestMessage?.message || "",
      lastMessageAt: latestMessage ? iso(latestMessage.createdAt, true) : null,
      unreadCount: unreadCounts.get(groupId) || 0,
    });
  }
  res.json(result);
};
const addMembers = async (req, res) => {
  const { memberIds } = req.body || {};
  if (!Array.isArray(memberIds) || !memberIds.length) {
    throw new HttpError(422, "At least one member id is required");
  }
  const userId = currentUserId(req);
  const group = await getGroup(req.params.group_id);
  requireMember(group, userId);
  requireAdmin(group, userId);
  const additions = validIdStrings(memberIds);
  const oldMembers = [...(group.members || [])];
  const toAdd = additions.filter((id) => !oldMembers.includes(id));
  if (!toAdd.length) {
    return res.json(serializeGroup(group, await serializeMembers(oldMembers)));
  }
  const users = await collection("users")
    .find({ _id: { $in: toAdd.map((id) => new ObjectId(id)) } })
    .toArray();
  if (users.length !== toAdd.length) {
    throw new HttpError(400, "One or more members do not exist");
  }
  await collection("groups").updateOne(
    { _id: group._id, isDeleted: { $ne: true } },
    { $addToSet: { members: { $each: toAdd } } },
  );
  const updated = await getGroup(req.params.group_id);
  await broadcastGroupChange(req.params.group_id, oldMembers, updated, {
    event: "member_added",
    memberIds: toAdd,
    actorId: userId,
    message: "A member was added to the group.",
  });
  res.json(serializeGroup(updated, await serializeMembers(updated.members || [])));
};

const changeMembership = async (groupId, actorId, memberId) => {
  const group = await getGroup(groupId);
  requireMember(group, actorId);
  objectId(memberId, "member id");
  const selfLeave = actorId === memberId;
  if (!selfLeave) requireAdmin(group, actorId);
  const oldMembers = [...(group.members || [])];
  if (!oldMembers.includes(memberId)) {
    throw new HttpError(404, "User is not a group member");
  }
  const member = await collection("users").findOne(
    { _id: new ObjectId(memberId) },
    { projection: { name: 1 } },
  );
  const remaining = oldMembers.filter((id) => id !== memberId);
  let admins = adminIds(group).filter(
    (id) => id !== memberId && remaining.includes(id),
  );
  if (remaining.length && !admins.length) admins = [remaining[0]];
  let createdBy = group.createdBy;
  if (!remaining.includes(createdBy)) createdBy = admins[0] || null;
  const changes = { members: remaining, admins, createdBy };
  if (!remaining.length) {
    changes.isDeleted = true;
    changes.deletedAt = new Date();
  }
  await collection("groups").updateOne(
    { _id: group._id, isDeleted: { $ne: true }, members: memberId },
    { $set: changes },
  );
  const updated = await collection("groups").findOne({ _id: group._id });
  if (!updated) throw new HttpError(404, "Group not found");
  const eventName = selfLeave ? "member_left" : "member_removed";
  await broadcastGroupChange(groupId, oldMembers, updated, {
    event: eventName,
    memberId,
    memberName: member?.name || "A member",
    actorId,
    message: `${member?.name || "A member"} ${selfLeave ? "left the group" : "was removed from the group"}.`,
  });
  if (updated.isDeleted) {
    const deletion = { type: "group_deleted", groupId, deletedBy: actorId };
    manager.sendRoom(groupId, deletion);
    for (const userId of oldMembers) manager.sendUser(userId, deletion);
    manager.disconnectGroup(groupId);
  } else {
    manager.disconnectGroupUser(groupId, memberId);
  }
  return serializeGroup(updated, await serializeMembers(updated.members || []));
};

const leave = async (req, res) =>
  res.json(await changeMembership(
    req.params.group_id,
    currentUserId(req),
    currentUserId(req),
  ));

const removeMember = async (req, res) =>
  res.json(await changeMembership(
    req.params.group_id,
    currentUserId(req),
    req.params.member_id,
  ));

const deleteGroup = async (req, res) => {
  const userId = currentUserId(req);
  const group = await getGroup(req.params.group_id);
  requireMember(group, userId);
  requireAdmin(group, userId);
  const now = new Date();
  const result = await collection("groups").updateOne(
    { _id: group._id, isDeleted: { $ne: true } },
    { $set: { isDeleted: true, deletedAt: now, deletedBy: userId } },
  );
  if (!result.modifiedCount) throw new HttpError(404, "Group not found");
  const event = { type: "group_deleted", groupId: req.params.group_id, deletedBy: userId };
  manager.sendRoom(req.params.group_id, event);
  for (const memberId of group.members || []) manager.sendUser(memberId, event);
  manager.disconnectGroup(req.params.group_id);
  res.json({ id: req.params.group_id, deleted: true });
};

const listMessages = async (req, res) => {
  const userId = currentUserId(req);
  const group = await getGroup(req.params.groupId);
  requireMember(group, userId);
  const messages = await collection("group_messages")
    .find({
      $or: [
        { groupId: req.params.groupId },
        { roomId: req.params.groupId },
      ],
    })
    .sort({ createdAt: 1 })
    .toArray();
  res.json(messages.map(serializeGroupMessage));
};

const sendMessage = async (req, res) => {
  const userId = currentUserId(req);
  const group = await getGroup(req.params.group_id);
  requireMember(group, userId);
  if (typeof req.body?.message !== "string" || req.body.message.length < 1) {
    throw new HttpError(422, "Message is required");
  }
  const message = req.body.message.trim();
  if (!message) throw new HttpError(400, "Message cannot be empty");
  const sender = await collection("users").findOne({ _id: new ObjectId(userId) });
  const doc = {
    groupId: req.params.group_id,
    senderId: userId,
    senderName: sender?.name || "",
    message,
    createdAt: new Date(),
    edited: false,
    deleted: false,
    status: "sent",
  };
  const result = await collection("group_messages").insertOne(doc);
  doc._id = result.insertedId;
  res.json(serializeGroupMessage(doc));
};

module.exports = {
  create,
  listForUser,
  addMembers,
  leave,
  removeMember,
  deleteGroup,
  listMessages,
  sendMessage,
};

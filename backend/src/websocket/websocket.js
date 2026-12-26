const { WebSocketServer } = require("ws");
const { ObjectId } = require("mongoose").Types;
const {
  collection,
  objectId,
  verifyToken,
  iso,
} = require("../lib/compat");
const { manager } = require("../services/socket-manager");
const { createNotification } = require("../services/notifications.service");

const activeCalls = new Map();
const userActiveCall = new Map();

const closePolicy = (socket) => {
  if (socket.readyState === 1) socket.close(1008);
};

const rejectUpgrade = (socket, statusCode) => {
  if (socket.destroyed) return;
  const message = statusCode === 500 ? "Internal Server Error" : "Forbidden";
  socket.end(
    `HTTP/1.1 ${statusCode} ${message}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`,
  );
};

const deliverStatus = async (callId, status) => {
  const call = activeCalls.get(callId);
  if (!call) return;
  const now = new Date();
  const duration = call.startTime
    ? Math.max(0, Math.floor((now - call.startTime) / 1000))
    : 0;
  call.status = status;
  await collection("calls").updateOne(
    { _id: new ObjectId(callId) },
    { $set: { status, endTime: now, duration } },
  );
  const payload = { type: "call_ended", callId, status };
  manager.sendUser(call.callerId, payload);
  manager.sendUser(call.receiverId, payload);
  activeCalls.delete(callId);
  userActiveCall.delete(call.callerId);
  userActiveCall.delete(call.receiverId);
};

const expireConnectingCall = (callId) => {
  const timer = setTimeout(async () => {
    const call = activeCalls.get(callId);
    if (!call || call.status !== "connecting") return;
    await deliverStatus(callId, "failed");
  }, 30_000);
  timer.unref();
};

const expireRingingCall = (callId) => {
  const timer = setTimeout(async () => {
    const call = activeCalls.get(callId);
    if (!call || call.status !== "ringing") return;
    const now = new Date();
    call.status = "missed";
    await collection("calls").updateOne(
      { _id: new ObjectId(callId) },
      { $set: { status: "missed", endTime: now, duration: 0 } },
    );
    await createNotification(
      call.receiverId,
      call.callerId,
      `missed_call:${callId}`,
      `Missed ${call.callType} call`,
      "private",
      call.callerId,
      "call",
    );
    manager.sendUser(call.callerId, {
      type: "call_ended",
      callId,
      status: "missed",
    });
    manager.sendUser(call.receiverId, {
      type: "call_ended",
      callId,
      status: "missed",
    });
    activeCalls.delete(callId);
    userActiveCall.delete(call.callerId);
    userActiveCall.delete(call.receiverId);
  }, 40_000);
  timer.unref();
};

const handleCallEvent = async (userId, event) => {
  if (event.type === "call_start") {
    let receiverObjectId;
    try {
      receiverObjectId = objectId(event.receiverId);
    } catch {
      return;
    }
    if (
      !["audio", "video"].includes(event.callType) ||
      event.receiverId === userId
    ) {
      return;
    }
    const receiver = await collection("users").findOne(
      { _id: receiverObjectId },
      { projection: { _id: 1, name: 1 } },
    );
    if (!receiver) return;
    if (userActiveCall.has(userId) || userActiveCall.has(event.receiverId)) {
      manager.sendUser(userId, { type: "call_failed", reason: "busy" });
      return;
    }

    const callId = String(new ObjectId());
    const now = new Date();
    const call = {
      _id: new ObjectId(callId),
      callerId: userId,
      receiverId: event.receiverId,
      callType: event.callType,
      status: "ringing",
      createdAt: now,
      startTime: null,
      endTime: null,
      duration: 0,
    };
    activeCalls.set(callId, call);
    userActiveCall.set(userId, callId);
    userActiveCall.set(event.receiverId, callId);
    try {
      await collection("calls").insertOne(call);
    } catch {
      activeCalls.delete(callId);
      userActiveCall.delete(userId);
      userActiveCall.delete(event.receiverId);
      manager.sendUser(userId, {
        type: "call_failed",
        reason: "Call storage is unavailable.",
      });
      return;
    }

    if (!manager.activeUsers.has(event.receiverId)) {
      await collection("calls").updateOne(
        { _id: call._id },
        { $set: { status: "missed", endTime: now } },
      );
      await createNotification(
        event.receiverId,
        userId,
        `missed_call:${callId}`,
        `Missed ${event.callType} call`,
        "private",
        userId,
        "call",
      );
      activeCalls.delete(callId);
      userActiveCall.delete(userId);
      userActiveCall.delete(event.receiverId);
      manager.sendUser(userId, {
        type: "call_failed",
        callId,
        reason: "offline",
      });
      return;
    }

    const data = {
      callId,
      callerId: userId,
      receiverId: event.receiverId,
      callType: event.callType,
      status: "ringing",
    };
    manager.sendUser(userId, { type: "call_ringing", call: data });
    manager.sendUser(event.receiverId, { type: "call_incoming", call: data });
    expireRingingCall(callId);
    return;
  }

  if (!["call_accept", "call_end", "call_offer", "call_answer", "call_ice"].includes(event.type)) {
    return;
  }
  const callId = event.callId;
  const call = activeCalls.get(callId || "");
  if (!call || ![call.callerId, call.receiverId].includes(userId)) return;
  const otherId = userId === call.callerId ? call.receiverId : call.callerId;

  if (event.type === "call_accept") {
    if (userId !== call.receiverId || call.status !== "ringing") return;
    const now = new Date();
    call.status = "connecting";
    call.startTime = now;
    await collection("calls").updateOne(
      { _id: call._id },
      { $set: { status: "connecting", startTime: now } },
    );
    manager.sendUser(call.callerId, { type: "call_accepted", callId });
    expireConnectingCall(callId);
    return;
  }

  if (event.type === "call_end") {
    const status = ["rejected", "cancelled", "ended", "failed"].includes(
      event.status,
    )
      ? event.status
      : "ended";
    const now = new Date();
    const duration = call.startTime
      ? Math.max(0, Math.floor((now - call.startTime) / 1000))
      : 0;
    call.status = status;
    await collection("calls").updateOne(
      { _id: call._id },
      { $set: { status, endTime: now, duration } },
    );
    manager.sendUser(otherId, { type: "call_ended", callId, status });
    activeCalls.delete(callId);
    userActiveCall.delete(call.callerId);
    userActiveCall.delete(call.receiverId);
    return;
  }

  if (!["connecting", "connected"].includes(call.status)) return;
  if (event.type === "call_offer") {
    if (
      userId === call.callerId &&
      event.offer &&
      typeof event.offer === "object" &&
      event.offer.type === "offer"
    ) {
      manager.sendUser(otherId, {
        type: "call_offer",
        callId,
        offer: event.offer,
      });
    }
  } else if (event.type === "call_answer") {
    if (
      userId === call.receiverId &&
      event.answer &&
      typeof event.answer === "object" &&
      event.answer.type === "answer"
    ) {
      call.status = "connected";
      await collection("calls").updateOne(
        { _id: call._id },
        { $set: { status: "connected" } },
      );
      manager.sendUser(otherId, {
        type: "call_answer",
        callId,
        answer: event.answer,
      });
    }
  } else if (event.type === "call_ice" && event.candidate && typeof event.candidate === "object") {
    manager.sendUser(otherId, {
      type: "call_ice",
      callId,
      candidate: event.candidate,
    });
  }
};

const handlePrivateEvent = async (userId, socket, event) => {
  if (event.type === "activity") {
    const now = new Date();
    const { wasOnline, isOnline } = manager.setUserActive(userId, socket, true);
    await collection("users").updateOne(
      { _id: new ObjectId(userId) },
      { $set: { lastSeen: now, isOnline } },
    );
    if (!wasOnline) {
      manager.sendAll({ type: "user_online", userId });
    } else {
      manager.sendAll({
        type: "user_activity",
        userId,
        lastSeen: iso(now, true),
      });
    }
    return;
  }

  if (event.type === "inactive") {
    const { wasOnline, isOnline } = manager.setUserActive(userId, socket, false);
    await collection("users").updateOne(
      { _id: new ObjectId(userId) },
      { $set: { isOnline } },
    );
    if (wasOnline && !isOnline) {
      const user = await collection("users").findOne(
        { _id: new ObjectId(userId) },
        { projection: { lastSeen: 1 } },
      );
      manager.sendAll({
        type: "user_offline",
        userId,
        lastSeen: iso(user?.lastSeen, true),
      });
    }
    return;
  }

  if (typeof event.type === "string" && event.type.startsWith("call_")) {
    await handleCallEvent(userId, event);
    return;
  }

  if (event.type === "typing") {
    let receiverId;
    try {
      receiverId = String(objectId(event.receiverId));
    } catch {
      return;
    }
    if (
      receiverId === userId ||
      !(await collection("users").findOne(
        { _id: new ObjectId(receiverId) },
        { projection: { _id: 1 } },
      ))
    ) {
      return;
    }
    const active = event.active !== false;
    if (
      !manager.updateTyping(
        manager.privateTyping,
        `${userId}:${receiverId}`,
        socket,
        active,
      )
    ) {
      return;
    }
    const sender = await collection("users").findOne(
      { _id: new ObjectId(userId) },
      { projection: { name: 1 } },
    );
    manager.sendUser(receiverId, {
      type: "typing",
      senderId: userId,
      receiverId,
      senderName: sender?.name || "Someone",
      active,
    });
    return;
  }

  if (event.type === "seen") {
    const senderId = event.senderId;
    if (event.receiverId !== userId || !senderId) return;
    const messages = await collection("messages")
      .find({
        senderId,
        receiverId: userId,
        seen: { $ne: true },
      })
      .toArray();
    const messageIds = messages.map((message) => String(message._id));
    if (messages.length) await collection("messages").updateMany(
      { _id: { $in: messages.map((message) => message._id) }, senderId, receiverId: userId, seen: { $ne: true } },
      { $set: { seen: true, status: "seen" } },
    );
    await collection("notifications").updateMany(
      {
        userId,
        conversationType: "private",
        conversationId: senderId,
        read: { $ne: true },
      },
      { $set: { read: true } },
    );
    manager.sendUser(userId, {
      type: "notifications_read",
      conversationId: senderId,
    });
    manager.sendUser(senderId, {
      type: "seen_update",
      conversationId: userId,
      messageIds,
      from: userId,
    });
    return;
  }

  if (event.type === "edit_message" || event.type === "delete_message") {
    let messageId;
    try {
      messageId = objectId(event.messageId, "message id");
    } catch {
      return;
    }
    const message = await collection("messages").findOne({ _id: messageId });
    if (!message || message.senderId !== userId) return;
    if (event.type === "edit_message") {
      const updatedMessage = (event.message || "").trim();
      await collection("messages").updateOne(
        { _id: messageId },
        { $set: { message: updatedMessage, edited: true } },
      );
      const payload = {
        type: "message_edited",
        messageId: String(messageId),
        message: event.message,
      };
      manager.sendUser(message.senderId, payload);
      manager.sendUser(message.receiverId, payload);
    } else {
      await collection("messages").updateOne(
        { _id: messageId },
        { $set: { deleted: true, message: "" } },
      );
      const payload = {
        type: "message_deleted",
        messageId: String(messageId),
      };
      manager.sendUser(message.senderId, payload);
      manager.sendUser(message.receiverId, payload);
    }
    return;
  }

  if (event.type === "message") {
    const receiverId = event.receiverId;
    if (
      event.senderId !== userId ||
      !receiverId ||
      receiverId === userId
    ) {
      return;
    }
    let receiverObjectId;
    try {
      receiverObjectId = objectId(receiverId);
    } catch {
      return;
    }
    if (
      !(await collection("users").findOne(
        { _id: receiverObjectId },
        { projection: { _id: 1 } },
      ))
    ) {
      return;
    }
    const messageText = (event.message || "").trim();
    const imageUrl = event.image;
    const attachmentUrl = event.attachmentUrl;
    if (!messageText && !imageUrl && !attachmentUrl) return;
    const duration = event.durationSeconds;
    const now = new Date();
    const message = {
      senderId: event.senderId,
      receiverId,
      message: messageText,
      image: imageUrl ?? null,
      attachmentUrl: attachmentUrl ?? null,
      mediaType: event.mediaType ?? null,
      fileName: event.fileName ?? null,
      mediaPublicId: event.mediaPublicId ?? null,
      mediaResourceType: event.mediaResourceType ?? null,
      voiceMessage: Boolean(event.voiceMessage),
      durationSeconds:
        typeof duration === "number" && duration >= 0 && duration <= 3600
          ? duration
          : null,
      createdAt: now,
      status: manager.userConnections.has(receiverId) ? "delivered" : "sent",
      edited: false,
      deleted: false,
      seen: false,
    };
    const result = await collection("messages").insertOne(message);
    manager.sendUser(receiverId, {
      type: "message",
      data: {
        id: String(result.insertedId),
        ...message,
        createdAt: iso(now),
      },
    });
    manager.sendUser(userId, {
      type: "message",
      data: {
        id: String(result.insertedId),
        ...message,
        createdAt: iso(now),
      },
    });
    await createNotification(
      receiverId,
      userId,
      `private_message:${result.insertedId}`,
      messageText || event.fileName || "Shared a file",
      "private",
      userId,
    );
  }
};

const handleGroupEvent = async (userId, socket, roomId, event) => {
  const senderId = event.senderId || userId;
  if (senderId !== userId) return;
  let group;
  try {
    group = await collection("groups").findOne({
      _id: objectId(roomId),
      isDeleted: { $ne: true },
    });
  } catch {
    closePolicy(socket);
    return;
  }
  if (!group || !group.members?.includes(userId)) {
    closePolicy(socket);
    return;
  }

  if (event.type === "group_typing") {
    const active = event.active !== false;
    if (
      !manager.updateTyping(
        manager.groupTyping,
        `${roomId}:${userId}`,
        socket,
        active,
      )
    ) {
      return;
    }
    const sender = await collection("users").findOne(
      { _id: new ObjectId(userId) },
      { projection: { name: 1 } },
    );
    manager.sendRoom(roomId, {
      type: "group_typing",
      groupId: roomId,
      senderId: userId,
      senderName: sender?.name || "Someone",
      active,
    });
    return;
  }

  if (!["group_message", "message"].includes(event.type)) return;
  const message = (event.message || "").trim();
  const attachmentUrl = event.attachmentUrl;
  if (!message && !attachmentUrl) return;
  const sender = await collection("users").findOne({
    _id: new ObjectId(userId),
  });
  const now = new Date();
  const doc = {
    groupId: roomId,
    senderId: userId,
    senderName: sender?.name || "",
    message,
    attachmentUrl: attachmentUrl ?? null,
    mediaType: event.mediaType ?? null,
    fileName: event.fileName ?? null,
    mediaPublicId: event.mediaPublicId ?? null,
    mediaResourceType: event.mediaResourceType ?? null,
    voiceMessage: Boolean(event.voiceMessage),
    durationSeconds:
      typeof event.durationSeconds === "number" &&
      event.durationSeconds >= 0 &&
      event.durationSeconds <= 3600
        ? event.durationSeconds
        : null,
    createdAt: now,
    edited: false,
    deleted: false,
    status: "sent",
  };
  const result = await collection("group_messages").insertOne(doc);
  const payload = {
    type: "group_message",
    groupId: roomId,
    data: {
      id: String(result.insertedId),
      groupId: roomId,
      senderId: userId,
      senderName: doc.senderName,
      message,
      attachmentUrl: attachmentUrl ?? null,
      mediaType: event.mediaType ?? null,
      fileName: event.fileName ?? null,
      mediaPublicId: event.mediaPublicId ?? null,
      mediaResourceType: event.mediaResourceType ?? null,
      voiceMessage: doc.voiceMessage,
      durationSeconds: doc.durationSeconds,
      createdAt: iso(now, true),
      edited: false,
      deleted: false,
      status: "sent",
    },
  };
  manager.sendRoom(roomId, payload);
  for (const memberId of group.members) {
    if (memberId === userId) continue;
    manager.sendUser(memberId, payload);
    await createNotification(
      memberId,
      userId,
      `group_message:${result.insertedId}:${memberId}`,
      message || event.fileName || "Shared a file",
      "group",
      roomId,
    );
  }
};

const attachFastApiWebSockets = (server) => {
  const wss = new WebSocketServer({ noServer: true });

  server.on("upgrade", (request, socket, head) => {
    const url = new URL(request.url, "http://localhost");
    if (url.pathname !== "/ws/chat" && !url.pathname.startsWith("/ws/group/")) {
      socket.destroy();
      return;
    }
    const authorize = async () => {
      let payload;
      let userId;
      try {
        payload = verifyToken(url.searchParams.get("token") || "");
        userId = String(objectId(payload.user_id));
      } catch {
        rejectUpgrade(socket, 403);
        return;
      }

      const roomId = url.pathname.startsWith("/ws/group/")
        ? url.pathname.slice("/ws/group/".length)
        : null;
      if (roomId !== null) {
        let group;
        try {
          group = await collection("groups").findOne({
            _id: objectId(roomId),
            isDeleted: { $ne: true },
          });
        } catch {
          rejectUpgrade(socket, 403);
          return;
        }
        if (!group || !group.members?.includes(userId)) {
          rejectUpgrade(socket, 403);
          return;
        }
      }
      if (socket.destroyed) return;
      request.fastApiAuth = { payload, userId };
      wss.handleUpgrade(request, socket, head, (webSocket) => {
        wss.emit("connection", webSocket, request, url);
      });
    };
    authorize().catch((error) => {
      console.error("WebSocket authorization failed:", error.message);
      rejectUpgrade(socket, 500);
    });
  });

  wss.on("connection", async (socket, _request, url) => {
    let payload;
    let userId;
    try {
      payload = _request.fastApiAuth.payload;
      userId = _request.fastApiAuth.userId;
    } catch {
      closePolicy(socket);
      return;
    }

    const isGroup = url.pathname.startsWith("/ws/group/");
    const roomId = isGroup ? url.pathname.slice("/ws/group/".length) : null;
    let ready = false;
    const pendingEvents = [];
    const processEvent = (raw) => {
      let event;
      try { event = JSON.parse(raw.toString()); } catch { return; }
      Promise.resolve(
        isGroup
          ? handleGroupEvent(userId, socket, roomId, event)
          : handlePrivateEvent(userId, socket, event),
      ).catch((error) => {
        console.error("WebSocket event failed:", error.message);
        if (socket.readyState === 1) socket.close(1011, "Internal server error");
      });
    };
    const markReady = () => {
      ready = true;
      while (pendingEvents.length) processEvent(pendingEvents.shift());
    };
    socket.on("message", (raw) => {
      if (!ready) pendingEvents.push(raw);
      else processEvent(raw);
    });

    if (isGroup) {
      let group;
      try {
        group = await collection("groups").findOne({
          _id: objectId(roomId),
          isDeleted: { $ne: true },
        });
      } catch {
        closePolicy(socket);
        return;
      }
      if (!group || !group.members?.includes(userId)) {
        closePolicy(socket);
        return;
      }
      manager.addRoom(roomId, userId, socket);
      markReady();
    } else {
      const becameOnline = manager.addUser(userId, socket);
      markReady();
      await collection("users").updateOne(
        { _id: new ObjectId(userId) },
        { $set: { isOnline: true, lastSeen: new Date() } },
      );
      if (becameOnline) manager.sendAll({ type: "user_online", userId });
      manager.sendUser(userId, {
        type: "online_list",
        users: [...manager.activeUsers],
      });
      const missed = await collection("messages")
        .find({ receiverId: userId, status: { $ne: "seen" } })
        .toArray();
      manager.sendUser(userId, {
        type: "sync_messages",
        data: missed.map((message) => {
          const item = { ...message, id: String(message._id) };
          delete item._id;
          if (item.createdAt instanceof Date) {
            item.createdAt = item.createdAt.toISOString().replace(/Z$/, "");
          }
          return item;
        }),
      });
    }
    socket.on("close", async () => {
      if (isGroup) {
        if (
          manager.clearTyping(
            manager.groupTyping,
            `${roomId}:${userId}`,
            socket,
          )
        ) {
          manager.sendRoom(roomId, {
            type: "group_typing",
            groupId: roomId,
            senderId: userId,
            active: false,
          });
        }
        manager.removeRoom(roomId, socket);
        return;
      }

      const stoppedReceivers = manager.clearPrivateTyping(userId, socket);
      if (stoppedReceivers.length) {
        const sender = await collection("users").findOne(
          { _id: new ObjectId(userId) },
          { projection: { name: 1 } },
        );
        for (const receiverId of stoppedReceivers) {
          manager.sendUser(receiverId, {
            type: "typing",
            senderId: userId,
            senderName: sender?.name || "Someone",
            active: false,
            receiverId,
          });
        }
      }

      if (!manager.removeUser(userId, socket)) return;
      const callId = userActiveCall.get(userId);
      const call = activeCalls.get(callId || "");
      if (call) {
        const now = new Date();
        const terminal =
          call.status === "ringing"
            ? call.receiverId === userId
              ? "missed"
              : "cancelled"
            : "ended";
        const duration = call.startTime
          ? Math.max(0, Math.floor((now - call.startTime) / 1000))
          : 0;
        call.status = terminal;
        await collection("calls").updateOne(
          { _id: new ObjectId(callId) },
          {
            $set: {
              status: terminal,
              endTime: now,
              duration,
            },
          },
        );
        const otherId =
          call.callerId === userId ? call.receiverId : call.callerId;
        manager.sendUser(otherId, {
          type: "call_ended",
          callId,
          status: terminal,
        });
        activeCalls.delete(callId);
        userActiveCall.delete(call.callerId);
        userActiveCall.delete(call.receiverId);
      }
      const lastSeen = new Date();
      await collection("users").updateOne(
        { _id: new ObjectId(userId) },
        { $set: { isOnline: false, lastSeen } },
      );
      manager.sendAll({
        type: "user_offline",
        userId,
        lastSeen: iso(lastSeen, true),
      });
    });
  });

  return wss;
};

module.exports = { attachFastApiWebSockets };

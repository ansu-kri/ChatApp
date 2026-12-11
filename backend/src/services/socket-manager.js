const { WebSocket } = require("ws");

class FastApiSocketManager {
  constructor() {
    this.userConnections = new Map();
    this.inactiveConnections = new Set();
    this.rooms = new Map();
    this.privateTyping = new Map();
    this.groupTyping = new Map();
  }

  get activeUsers() {
    return new Set(
      [...this.userConnections.entries()]
        .filter(([, sockets]) =>
          [...sockets].some((socket) => !this.inactiveConnections.has(socket)),
        )
        .map(([userId]) => userId),
    );
  }

  addUser(userId, socket) {
    const sockets = this.userConnections.get(userId) || new Set();
    const wasOnline = [...sockets].some(
      (connection) => !this.inactiveConnections.has(connection),
    );
    sockets.add(socket);
    this.userConnections.set(userId, sockets);
    this.inactiveConnections.delete(socket);
    return !wasOnline;
  }

  removeUser(userId, socket) {
    const sockets = this.userConnections.get(userId);
    if (!sockets || !sockets.has(socket)) return false;
    const wasOnline = [...sockets].some(
      (connection) => !this.inactiveConnections.has(connection),
    );
    sockets.delete(socket);
    this.inactiveConnections.delete(socket);
    const isOnline = [...sockets].some(
      (connection) => !this.inactiveConnections.has(connection),
    );
    if (!sockets.size) this.userConnections.delete(userId);
    return wasOnline && !isOnline;
  }

  setUserActive(userId, socket, active) {
    const sockets = this.userConnections.get(userId) || new Set();
    const wasOnline = [...sockets].some(
      (connection) => !this.inactiveConnections.has(connection),
    );
    if (active) this.inactiveConnections.delete(socket);
    else this.inactiveConnections.add(socket);
    const isOnline = [...sockets].some(
      (connection) => !this.inactiveConnections.has(connection),
    );
    return { wasOnline, isOnline };
  }

  addRoom(roomId, userId, socket) {
    const room = this.rooms.get(roomId) || new Map();
    room.set(socket, userId);
    this.rooms.set(roomId, room);
  }

  removeRoom(roomId, socket) {
    const room = this.rooms.get(roomId);
    if (!room) return;
    room.delete(socket);
    if (!room.size) this.rooms.delete(roomId);
  }

  send(socket, value) {
    if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(value));
  }

  sendUser(userId, value) {
    for (const socket of this.userConnections.get(userId) || []) {
      this.send(socket, value);
    }
  }

  sendAll(value) {
    for (const sockets of this.userConnections.values()) {
      for (const socket of sockets) this.send(socket, value);
    }
  }

  sendRoom(roomId, value) {
    for (const socket of this.rooms.get(roomId)?.keys() || []) {
      this.send(socket, value);
    }
  }

  userSockets(roomId, userId) {
    return [...(this.rooms.get(roomId) || new Map()).entries()]
      .filter(([, memberId]) => memberId === userId)
      .map(([socket]) => socket);
  }

  disconnectGroupUser(roomId, userId, code = 1008, reason = "Group membership ended") {
    for (const socket of this.userSockets(roomId, userId)) {
      if (this.clearTyping(this.groupTyping, `${roomId}:${userId}`, socket)) {
        this.sendRoom(roomId, {
          type: "group_typing",
          groupId: roomId,
          senderId: userId,
          active: false,
        });
      }
      this.removeRoom(roomId, socket);
      if (socket.readyState === WebSocket.OPEN) socket.close(code, reason);
    }
  }

  disconnectGroup(roomId) {
    for (const socket of this.rooms.get(roomId)?.keys() || []) {
      this.removeRoom(roomId, socket);
      if (socket.readyState === WebSocket.OPEN) {
        socket.close(1008, "Group was deleted");
      }
    }
  }

  updateTyping(store, key, socket, active) {
    const sockets = store.get(key) || new Set();
    const wasActive = sockets.size > 0;
    if (active) sockets.add(socket);
    else sockets.delete(socket);
    if (sockets.size) store.set(key, sockets);
    else store.delete(key);
    return wasActive !== (sockets.size > 0);
  }

  clearTyping(store, key, socket) {
    const sockets = store.get(key);
    if (!sockets) return false;
    sockets.delete(socket);
    if (sockets.size) return false;
    store.delete(key);
    return true;
  }

  clearPrivateTyping(userId, socket) {
    const receivers = [];
    for (const [key, sockets] of this.privateTyping) {
      const [senderId, receiverId] = key.split(":");
      if (senderId !== userId) continue;
      sockets.delete(socket);
      if (!sockets.size) {
        this.privateTyping.delete(key);
        receivers.push(receiverId);
      }
    }
    return receivers;
  }
}

const manager = new FastApiSocketManager();

module.exports = { manager };

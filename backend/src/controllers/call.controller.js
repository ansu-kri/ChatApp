const crypto = require("crypto");
const { HttpError, collection, iso } = require("../lib/compat");

const history = async (req, res) => {
  const userId = req.tokenPayload.user_id;
  if (!userId) throw new HttpError(401, "Invalid user session");
  const calls = await collection("calls")
    .find({ $or: [{ callerId: userId }, { receiverId: userId }] })
    .sort({ createdAt: -1 })
    .limit(100)
    .toArray();
  res.json(
    calls.map((call) => ({
      id: String(call._id),
      callerId: call.callerId,
      receiverId: call.receiverId,
      callType: call.callType,
      status: call.status,
      startTime: iso(call.startTime || call.createdAt, true),
      endTime: iso(call.endTime, true),
      duration: call.duration || 0,
    })),
  );
};

const iceServers = async (req, res) => {
  const userId = req.tokenPayload.user_id;
  const servers = [{ urls: "stun:stun.l.google.com:19302" }];
  const urls = (process.env.TURN_URLS || "")
    .split(",")
    .map((url) => url.trim())
    .filter(Boolean);
  const secret = process.env.TURN_SHARED_SECRET;
  if (urls.length && secret && userId) {
    const username = `${Math.floor(Date.now() / 1000) + 3600}:${userId}`;
    const credential = crypto
      .createHmac("sha1", secret)
      .update(username)
      .digest("base64");
    servers.push({ urls, username, credential });
  }
  res.json({ iceServers: servers });
};

module.exports = { history, iceServers };

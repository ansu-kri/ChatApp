const path = require("path");
const fs = require("fs/promises");
const crypto = require("crypto");
const { uploadToCloudinary } = require("../lib/cloudinary");
const {
  HttpError,
  collection,
  objectId,
} = require("../lib/compat");

const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;
const UPLOAD_DIR = path.resolve(__dirname, "../../private_uploads");

const detectMedia = (data, declaredType) => {
  if (data.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return ["image/jpeg", ".jpg"];
  if (data.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return ["image/png", ".png"];
  const signature = data.subarray(0, 6).toString("ascii");
  if (signature === "GIF87a" || signature === "GIF89a") return ["image/gif", ".gif"];
  if (
    data.length >= 12 &&
    data.subarray(0, 4).toString("ascii") === "RIFF" &&
    data.subarray(8, 12).toString("ascii") === "WEBP"
  ) return ["image/webp", ".webp"];
  if (data.length >= 12 && data.subarray(4, 8).toString("ascii") === "ftyp") {
    return [declaredType === "audio/mp4" ? "audio/mp4" : "video/mp4", ".mp4"];
  }
  if (data.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]))) {
    return [declaredType === "audio/webm" ? "audio/webm" : "video/webm", ".webm"];
  }
  if (data.subarray(0, 4).toString("ascii") === "OggS") return ["audio/ogg", ".ogg"];
  return [null, null];
};

const upload = async (req, res) => {
  const purpose = req.query.purpose === undefined ? "attachment" : req.query.purpose;
  if (!["attachment", "group-avatar", "profile-avatar"].includes(purpose)) {
    throw new HttpError(400, "Unsupported upload purpose");
  }
  if (!req.file) throw new HttpError(422, "File is required");
  if (!req.file.buffer.length) throw new HttpError(413, "File must be smaller than 25 MB");

  const [mediaType] = detectMedia(
    req.file.buffer.subarray(0, 16),
    req.file.mimetype,
  );
  if (!mediaType || ![mediaType, "application/octet-stream"].includes(req.file.mimetype)) {
    throw new HttpError(415, "Unsupported or invalid media file");
  }
  if (
    ["group-avatar", "profile-avatar"].includes(purpose) &&
    !["image/png", "image/jpeg", "image/webp"].includes(mediaType)
  ) {
    throw new HttpError(
      415,
      purpose === "group-avatar"
        ? "Group images must be PNG, JPG, JPEG, or WEBP"
        : "Profile images must be PNG, JPG, JPEG, or WEBP",
    );
  }
  if (
    ["group-avatar", "profile-avatar"].includes(purpose) &&
    req.file.buffer.length > 5 * 1024 * 1024
  ) {
    throw new HttpError(
      413,
      purpose === "group-avatar"
        ? "Group images must be 5 MB or smaller"
        : "Profile images must be 5 MB or smaller",
    );
  }

  const mediaId = crypto.randomUUID().replace(/-/g, "");
  const fileName = path.basename(req.file.originalname || "media").slice(0, 180);
  const result = await uploadToCloudinary(req.file.buffer, {
    folder: "chatty/media",
    resource_type: "auto",
  });
  if (!result?.secure_url || !result?.public_id || !result?.resource_type) {
    throw new HttpError(502, "Cloudinary did not return a permanent media URL");
  }

  await collection("uploads").insertOne({
    _id: mediaId,
    ownerId: req.tokenPayload.user_id,
    purpose,
    secureUrl: result.secure_url,
    publicId: result.public_id,
    resourceType: result.resource_type,
    mediaType,
    fileName,
    createdAt: new Date(),
  });
  res.json({
    mediaUrl: result.secure_url,
    secureUrl: result.secure_url,
    publicId: result.public_id,
    resourceType: result.resource_type,
    mediaType,
    fileName,
  });
};

const serveMedia = async (req, res) => {
  const record = await collection("uploads").findOne({
    _id: req.params.media_id,
  });
  if (!record) throw new HttpError(404, "Media not found");
  const userId = req.tokenPayload.user_id;
  const url = `/api/upload/media/${req.params.media_id}`;
  const attachmentUrls = [url, record.secureUrl].filter(Boolean);
  const privateMessage = await collection("messages").findOne({
    attachmentUrl: { $in: attachmentUrls },
    $or: [{ senderId: userId }, { receiverId: userId }],
  });

  let groupMessage = null;
  if (!privateMessage) {
    groupMessage = await collection("group_messages").findOne({ attachmentUrl: { $in: attachmentUrls } });
    if (groupMessage) {
      let accessGroup = null;
      try {
        accessGroup = await collection("groups").findOne({
          _id: objectId(groupMessage.groupId),
          members: userId,
          isDeleted: { $ne: true },
        });
      } catch {
        accessGroup = null;
      }
      if (!accessGroup) groupMessage = null;
    }
  }

  let groupAvatar = null;
  if (!privateMessage && !groupMessage) {
    groupAvatar = await collection("groups").findOne({
      groupImage: { $in: attachmentUrls },
      members: userId,
      isDeleted: { $ne: true },
    });
  }
  const profileAvatar = await collection("users").findOne({ avatar: { $in: attachmentUrls } });
  if (!privateMessage && !groupMessage && !groupAvatar && !profileAvatar) {
    throw new HttpError(403, "You are not allowed to view this media");
  }

  if (record.secureUrl) return res.redirect(302, record.secureUrl);
  const resolvedPath = path.resolve(record.path || "");
  const fileStat = await fs.stat(resolvedPath).catch(() => null);
  if (path.dirname(resolvedPath) !== path.resolve(UPLOAD_DIR) || !fileStat?.isFile()) {
    throw new HttpError(404, "Media not found");
  }
  res.type(record.mediaType);
  res.setHeader("Content-Disposition", "inline");
  res.sendFile(resolvedPath);
};

module.exports = { MAX_UPLOAD_BYTES, upload, serveMedia, detectMedia };

const express = require("express");
const multer = require("multer");
const { asyncRoute } = require("../lib/compat");
const { requireBearerToken } = require("../middleware/security.middleware");
const controller = require("../controllers/upload.controller");

const uploadFile = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: controller.MAX_UPLOAD_BYTES },
});
const router = express.Router();
router.use(requireBearerToken);

router.post("/", uploadFile.single("file"), asyncRoute(controller.upload));
router.get("/media/:media_id", asyncRoute(controller.serveMedia));

module.exports = router;

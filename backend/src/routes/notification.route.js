const express = require("express");
const { asyncRoute } = require("../lib/compat");
const { requireBearerToken } = require("../middleware/security.middleware");
const controller = require("../controllers/notification.controller");

const router = express.Router();
router.use(requireBearerToken);

router.get("/", asyncRoute(controller.list));
router.patch("/read-all", asyncRoute(controller.markAllRead));
router.patch("/group/:group_id/read", asyncRoute(controller.markGroupRead));
router.delete("/", asyncRoute(controller.clear));
router.patch("/:notification_id/read", asyncRoute(controller.markRead));

module.exports = router;

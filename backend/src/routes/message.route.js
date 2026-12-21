const express = require("express");
const { asyncRoute } = require("../lib/compat");
const { requireBearerToken } = require("../middleware/security.middleware");
const controller = require("../controllers/message.controller");

const router = express.Router();
router.use(requireBearerToken);

router.patch("/read-all", asyncRoute(controller.markAllRead));
router.post("/conversations", asyncRoute(controller.startConversation));
router.get("/:senderId/:receiverId", asyncRoute(controller.getConversation));
router.put("/edit/:message_id", asyncRoute(controller.editMessage));
router.delete("/delete/:message_id", asyncRoute(controller.deleteMessage));

module.exports = router;

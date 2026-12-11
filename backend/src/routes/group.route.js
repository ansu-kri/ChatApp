const express = require("express");
const { asyncRoute } = require("../lib/compat");
const { requireBearerToken } = require("../middleware/security.middleware");
const controller = require("../controllers/group.controller");

const router = express.Router();
router.use(requireBearerToken);

router.post("/create", asyncRoute(controller.create));
router.get("/user/:user_id", asyncRoute(controller.listForUser));
router.post("/:group_id/members", asyncRoute(controller.addMembers));
router.delete("/:group_id/members/me", asyncRoute(controller.leave));
router.delete("/:group_id/members/:member_id", asyncRoute(controller.removeMember));
router.delete("/:group_id", asyncRoute(controller.deleteGroup));
router.get("/messages/:groupId", asyncRoute(controller.listMessages));
router.post("/:group_id/messages", asyncRoute(controller.sendMessage));

module.exports = router;

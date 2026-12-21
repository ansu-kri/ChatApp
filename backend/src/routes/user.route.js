const express = require("express");
const { asyncRoute } = require("../lib/compat");
const { requireBearerToken } = require("../middleware/security.middleware");
const controller = require("../controllers/user.controller");

const router = express.Router();
router.use(requireBearerToken);

router.get("/me", asyncRoute(controller.getMe));
router.patch("/me", asyncRoute(controller.updateMe));
router.get("/conversations", asyncRoute(controller.listConversations));
router.get("/", asyncRoute(controller.listUsers));

module.exports = router;

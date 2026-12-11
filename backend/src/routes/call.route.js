const express = require("express");
const { asyncRoute } = require("../lib/compat");
const { requireBearerToken } = require("../middleware/security.middleware");
const controller = require("../controllers/call.controller");

const router = express.Router();
router.use(requireBearerToken);

router.get("/history", asyncRoute(controller.history));
router.get("/ice-servers", asyncRoute(controller.iceServers));

module.exports = router;

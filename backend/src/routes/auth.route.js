const express = require("express");
const { asyncRoute } = require("../lib/compat");
const { requireBearerToken } = require("../middleware/security.middleware");
const controller = require("../controllers/auth.controller");

const router = express.Router();

router.post("/signup", asyncRoute(controller.signup));
router.post("/login", asyncRoute(controller.login));
router.post("/logout", requireBearerToken, asyncRoute(controller.logout));

module.exports = router;

const express = require("express");
const router = express.Router();
const auth = require("../middleware/authMiddleware");
const authorizeCollegeRoles = require("../middleware/organizationAuthorization");
const controller = require("../controllers/collegeController");

router.get("/", controller.listPublic);
router.get("/mine", auth(), controller.getMine);
router.get("/admin", auth("admin"), controller.listAdmin);
router.post("/", auth("user"), controller.create);
router.post("/:collegeId/verification", auth("admin"), controller.review);
router.get(
  "/:collegeId/memberships",
  auth(),
  authorizeCollegeRoles(["college_admin"]),
  controller.listMemberships
);
router.patch(
  "/:collegeId/memberships/:membershipId",
  auth(),
  authorizeCollegeRoles(["college_admin"]),
  controller.updateMembership
);
router.post(
  "/:collegeId/memberships",
  auth("user"),
  controller.requestMembership
);
router.patch("/:collegeId", auth(), controller.updateProfile);
router.get("/:collegeId", controller.getPublic);

module.exports = router;

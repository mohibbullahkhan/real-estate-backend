import { Router } from "express";
import { createInquiry, getInquiries, updateInquiryStatus, deleteInquiry } from "../controllers/inquiry.controller";
import { authMiddleware } from "../middleware/auth.middleware";

const router = Router();

router.post("/", createInquiry);
router.get("/", authMiddleware, getInquiries);
router.patch("/:id/status", authMiddleware, updateInquiryStatus);
router.delete("/:id", authMiddleware, deleteInquiry);

export default router;

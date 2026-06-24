import { Router, Request, Response } from "express";
import authRoutes from "./auth.routes";
import propertyRoutes from "./property.routes";
import inquiryRoutes from "./inquiry.routes";
import { authMiddleware } from "../middleware/auth.middleware";

const router = Router();

router.use("/auth", authRoutes);
router.use("/properties", propertyRoutes);
router.use("/inquiries", inquiryRoutes);

router.get("/protected/ping", authMiddleware, (req: Request, res: Response) => {
  res.status(200).json({
    success: true,
    message: "pong",
    user: req.user,
  });
});

export default router;

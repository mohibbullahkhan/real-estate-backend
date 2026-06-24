import { Router } from "express";
import { 
  getProperties, 
  getFeaturedProperties, 
  getProperty, 
  createProperty, 
  updateProperty, 
  updatePropertyStatus, 
  updatePropertyFeatured, 
  deleteProperty, 
  addPropertyImages, 
  removePropertyImage 
} from "../controllers/property.controller";
import { authMiddleware } from "../middleware/auth.middleware";
import { upload } from "../config/cloudinary";

const router = Router();

router.get("/", getProperties);
router.get("/featured", getFeaturedProperties);
router.get("/:id", getProperty);

router.post("/", authMiddleware, upload.fields([{ name: 'coverImage', maxCount: 1 }, { name: 'images', maxCount: 10 }]), createProperty);
router.put("/:id", authMiddleware, upload.fields([{ name: 'coverImage', maxCount: 1 }]), updateProperty);
router.patch("/:id/status", authMiddleware, updatePropertyStatus);
router.patch("/:id/featured", authMiddleware, updatePropertyFeatured);
router.delete("/:id", authMiddleware, deleteProperty);

router.post("/:id/images", authMiddleware, upload.array("images", 10), addPropertyImages);
router.delete("/:id/images/:imageId", authMiddleware, removePropertyImage);

export default router;

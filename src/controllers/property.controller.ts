import { Request, Response, NextFunction } from "express";
import { z } from "zod";
import prisma from "../config/db";
import { cloudinary } from "../config/cloudinary";

// ─────────────────────────────────────────────
// GET /api/properties   (public, supports filtering)
// ─────────────────────────────────────────────
export const getProperties = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const {
      page = "1",
      limit = "10",
      city,
      propertyType,
      listingType,
      status,
      minPrice,
      maxPrice,
      minBedrooms,
      search,
      featured,
    } = req.query;

    const pageNumber = parseInt(page as string, 10) || 1;
    const limitNumber = parseInt(limit as string, 10) || 10;
    const skip = (pageNumber - 1) * limitNumber;

    const filter: any = {};

    if (status) {
      filter.status = status as string;
    } else {
      filter.status = "ACTIVE";
    }

    if (featured === "true") filter.featured = true;
    if (city) filter.city = { contains: city as string, mode: "insensitive" };
    if (propertyType) filter.propertyType = propertyType as string;
    if (listingType) filter.listingType = listingType as string;

    if (minPrice || maxPrice) {
      filter.price = {};
      if (minPrice) filter.price.gte = parseFloat(minPrice as string);
      if (maxPrice) filter.price.lte = parseFloat(maxPrice as string);
    }

    if (minBedrooms) filter.bedrooms = { gte: parseInt(minBedrooms as string, 10) };

    if (search) {
      filter.OR = [
        { title: { contains: search as string, mode: "insensitive" } },
        { address: { contains: search as string, mode: "insensitive" } },
        { city: { contains: search as string, mode: "insensitive" } },
      ];
    }

    const [total, properties] = await Promise.all([
      prisma.property.count({ where: filter }),
      prisma.property.findMany({
        where: filter,
        skip,
        take: limitNumber,
        orderBy: { createdAt: "desc" },
        include: { propertyImages: true },
      }),
    ]);

    res.status(200).json({
      success: true,
      data: properties,
      total,
      page: pageNumber,
      totalPages: Math.ceil(total / limitNumber),
    });
  } catch (error) {
    next(error);
  }
};

// ─────────────────────────────────────────────
// GET /api/properties/featured  (public)
// ─────────────────────────────────────────────
export const getFeaturedProperties = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const properties = await prisma.property.findMany({
      where: { featured: true, status: "ACTIVE" },
      orderBy: { createdAt: "desc" },
      take: 6,
      include: { propertyImages: true },
    });
    res.status(200).json({ success: true, data: properties });
  } catch (error) {
    next(error);
  }
};

// ─────────────────────────────────────────────
// GET /api/properties/:id  (public)
// ─────────────────────────────────────────────
export const getProperty = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const id = req.params["id"] as string;

    const property = await prisma.property.findUnique({
      where: { id },
      include: { propertyImages: { orderBy: { order: "asc" } } },
    });

    if (!property) {
      res.status(404).json({ success: false, message: "Property not found" });
      return;
    }

    // Increment view count (fire-and-forget, don't await)
    prisma.property.update({ where: { id }, data: { viewCount: { increment: 1 } } }).catch(() => {});

    res.status(200).json({ success: true, data: property });
  } catch (error) {
    next(error);
  }
};

// ─────────────────────────────────────────────
// POST /api/properties  (admin)
// ─────────────────────────────────────────────
export const createProperty = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    console.log("BODY =>", req.body);
    console.log("FILES =>", req.files);

    const schema = z.object({
      title: z.string().min(1),
      description: z.string(),
      price: z.string().transform((val) => parseFloat(val)),
      bedrooms: z.string().transform((val) => parseInt(val, 10)),
      bathrooms: z.string().transform((val) => parseInt(val, 10)),
      squareArea: z.string().transform((val) => parseInt(val, 10)),
      address: z.string(),
      city: z.string(),
      state: z.string(),
      zipCode: z.string().optional(),
      country: z.string().optional().default("USA"),
      propertyType: z.enum(["HOUSE", "VILLA", "APARTMENT", "TOWNHOUSE"]),
      listingType: z.enum(["FOR_SALE", "FOR_RENT"]),
      amenities: z.string().optional(), // JSON string or comma-separated
      agentName: z.string().optional(),
      agentTitle: z.string().optional(),
      agentPhoto: z.string().optional(),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ success: false, message: "Invalid input", errors: parsed.error.issues });
      return;
    }

    const data = parsed.data;

    let amenitiesArr: string[] = [];
    if (data.amenities) {
      try {
        amenitiesArr = JSON.parse(data.amenities);
      } catch {
        amenitiesArr = data.amenities.split(",").map((a) => a.trim());
      }
    }

    const files = req.files as { [fieldname: string]: Express.Multer.File[] };
    const coverImageFile = files?.["coverImage"]?.[0];
    const galleryFiles = files?.["images"] || [];

    if (!coverImageFile) {
      res.status(400).json({ success: false, message: "coverImage is required" });
      return;
    }

    const property = await prisma.property.create({
      data: {
        title: data.title,
        description: data.description,
        price: data.price,
        bedrooms: data.bedrooms,
        bathrooms: data.bathrooms,
        squareArea: data.squareArea,
        address: data.address,
        city: data.city,
        state: data.state,
        zipCode: data.zipCode,
        country: data.country,
        propertyType: data.propertyType,
        listingType: data.listingType,
        amenities: amenitiesArr,
        agentName: data.agentName,
        agentTitle: data.agentTitle,
        agentPhoto: data.agentPhoto,
        coverImage: (coverImageFile as any).path,
        propertyImages: {
          create: galleryFiles.map((file: Express.Multer.File, index: number) => ({
            url: (file as any).path,
            order: index,
          })),
        },
      },
      include: { propertyImages: true },
    });

    res.status(201).json({ success: true, data: property });
  } catch (error) {
    next(error);
  }
};

// ─────────────────────────────────────────────
// PUT /api/properties/:id  (admin)
// ─────────────────────────────────────────────
export const updateProperty = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const id = req.params["id"] as string;

    const existing = await prisma.property.findUnique({ where: { id } });
    if (!existing) {
      res.status(404).json({ success: false, message: "Property not found" });
      return;
    }

    const schema = z.object({
      title: z.string().optional(),
      description: z.string().optional(),
      price: z.optional(z.string().transform((val) => parseFloat(val))),
      bedrooms: z.optional(z.string().transform((val) => parseInt(val, 10))),
      bathrooms: z.optional(z.string().transform((val) => parseInt(val, 10))),
      squareArea: z.optional(z.string().transform((val) => parseInt(val, 10))),
      address: z.string().optional(),
      city: z.string().optional(),
      state: z.string().optional(),
      zipCode: z.string().optional(),
      country: z.string().optional(),
      propertyType: z.enum(["HOUSE", "VILLA", "APARTMENT", "TOWNHOUSE"]).optional(),
      listingType: z.enum(["FOR_SALE", "FOR_RENT"]).optional(),
      amenities: z.string().optional(),
      agentName: z.string().optional(),
      agentTitle: z.string().optional(),
      agentPhoto: z.string().optional(),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ success: false, message: "Invalid input", errors: parsed.error.issues });
      return;
    }

    const data = parsed.data;
    const updateData: any = Object.fromEntries(
      Object.entries(data).filter(([_, v]) => v !== undefined)
    );

    if (data.amenities) {
      try {
        updateData.amenities = JSON.parse(data.amenities);
      } catch {
        updateData.amenities = data.amenities.split(",").map((a: string) => a.trim());
      }
    }

    const files = req.files as { [fieldname: string]: Express.Multer.File[] };
    const coverImageFile = files?.["coverImage"]?.[0];

    if (coverImageFile) {
      updateData.coverImage = (coverImageFile as any).path;
    }

    const updated = await prisma.property.update({
      where: { id },
      data: updateData,
      include: { propertyImages: true },
    });

    res.status(200).json({ success: true, data: updated });
  } catch (error) {
    next(error);
  }
};

// ─────────────────────────────────────────────
// PATCH /api/properties/:id/status  (admin)
// ─────────────────────────────────────────────
export const updatePropertyStatus = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const id = req.params["id"] as string;
    const { status } = req.body;

    const validStatuses = ["ACTIVE", "PENDING", "SOLD", "RENTED"];
    if (!validStatuses.includes(status)) {
      res.status(400).json({ success: false, message: "Invalid status. Must be one of: ACTIVE, PENDING, SOLD, RENTED" });
      return;
    }

    const property = await prisma.property.update({
      where: { id },
      data: { status },
    });

    res.status(200).json({ success: true, data: property });
  } catch (error) {
    next(error);
  }
};

// ─────────────────────────────────────────────
// PATCH /api/properties/:id/featured  (admin)
// ─────────────────────────────────────────────
export const updatePropertyFeatured = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const id = req.params["id"] as string;
    const { featured } = req.body;

    if (typeof featured !== "boolean") {
      res.status(400).json({ success: false, message: "featured must be a boolean" });
      return;
    }

    const property = await prisma.property.update({
      where: { id },
      data: { featured },
    });

    res.status(200).json({ success: true, data: property });
  } catch (error) {
    next(error);
  }
};

// ─────────────────────────────────────────────
// DELETE /api/properties/:id  (admin)
// ─────────────────────────────────────────────
export const deleteProperty = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const id = req.params["id"] as string;

    const existing = await prisma.property.findUnique({
      where: { id },
      include: { propertyImages: true },
    });

    if (!existing) {
      res.status(404).json({ success: false, message: "Property not found" });
      return;
    }

    // Helper: extract Cloudinary public_id from secure URL
    const getPublicId = (url: string) => {
      const parts = url.split("/");
      const filename = parts[parts.length - 1];
      return `real-estate-properties/${filename.split(".")[0]}`;
    };

    const deletePromises: Promise<any>[] = [];
    if (existing.coverImage) {
      deletePromises.push(cloudinary.uploader.destroy(getPublicId(existing.coverImage)));
    }
    for (const img of existing.propertyImages) {
      deletePromises.push(cloudinary.uploader.destroy(getPublicId(img.url)));
    }
    await Promise.allSettled(deletePromises);

    await prisma.property.delete({ where: { id } });

    res.status(200).json({ success: true, message: "Property deleted" });
  } catch (error) {
    next(error);
  }
};

// ─────────────────────────────────────────────
// POST /api/properties/:id/images  (admin)
// ─────────────────────────────────────────────
export const addPropertyImages = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const id = req.params["id"] as string;

    const existing = await prisma.property.findUnique({
      where: { id },
      include: { propertyImages: true },
    });

    if (!existing) {
      res.status(404).json({ success: false, message: "Property not found" });
      return;
    }

    const files = req.files as Express.Multer.File[];
    if (!files || files.length === 0) {
      res.status(400).json({ success: false, message: "No images provided" });
      return;
    }

    const currentMaxOrder =
      existing.propertyImages.length > 0
        ? Math.max(...existing.propertyImages.map((img) => img.order))
        : -1;

    const newImages = files.map((file: Express.Multer.File, index: number) => ({
      url: (file as any).path,
      order: currentMaxOrder + 1 + index,
      propertyId: id,
    }));

    await prisma.propertyImage.createMany({ data: newImages });

    const updatedProperty = await prisma.property.findUnique({
      where: { id },
      include: { propertyImages: { orderBy: { order: "asc" } } },
    });

    res.status(200).json({ success: true, data: updatedProperty });
  } catch (error) {
    next(error);
  }
};

// ─────────────────────────────────────────────
// DELETE /api/properties/:id/images/:imageId  (admin)
// ─────────────────────────────────────────────
export const removePropertyImage = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const id = req.params["id"] as string;
    const imageId = req.params["imageId"] as string;

    const image = await prisma.propertyImage.findUnique({ where: { id: imageId } });

    if (!image || image.propertyId !== id) {
      res.status(404).json({ success: false, message: "Image not found for this property" });
      return;
    }

    const getPublicId = (url: string) => {
      const parts = url.split("/");
      const filename = parts[parts.length - 1];
      return `real-estate-properties/${filename.split(".")[0]}`;
    };

    await cloudinary.uploader.destroy(getPublicId(image.url));
    await prisma.propertyImage.delete({ where: { id: imageId } });

    res.status(200).json({ success: true, message: "Image deleted" });
  } catch (error) {
    next(error);
  }
};

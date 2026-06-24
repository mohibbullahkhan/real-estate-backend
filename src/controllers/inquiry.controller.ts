import { Request, Response, NextFunction } from "express";
import { z } from "zod";
import prisma from "../config/db";
import { InquiryType, InquiryStatus } from "@prisma/client";

export const createInquiry = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const schema = z.object({
      name: z.string().min(1),
      email: z.string().email(),
      phone: z.string().optional(),
      message: z.string().min(1),
      propertyId: z.string().optional().nullable(),
      type: z.nativeEnum(InquiryType).default(InquiryType.QUESTION),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ success: false, message: "Invalid input", errors: parsed.error.issues });
      return;
    }

    const data = parsed.data;

    if (data.propertyId) {
      const property = await prisma.property.findUnique({ where: { id: data.propertyId } });
      if (!property) {
        res.status(404).json({ success: false, message: "Property not found" });
        return;
      }
    }

    const inquiry = await prisma.inquiry.create({
      data: {
        name: data.name,
        email: data.email,
        phone: data.phone,
        message: data.message,
        propertyId: data.propertyId,
        type: data.type,
      },
    });

    res.status(201).json({ success: true, data: inquiry });
  } catch (error) {
    next(error);
  }
};

export const getInquiries = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { status, type } = req.query;

    const filter: any = {};
    if (status) filter.status = status as InquiryStatus;
    if (type) filter.type = type as InquiryType;

    const inquiries = await prisma.inquiry.findMany({
      where: filter,
      orderBy: { createdAt: "desc" },
      include: {
        property: {
          select: { title: true, address: true },
        },
      },
    });

    res.status(200).json({ success: true, data: inquiries });
  } catch (error) {
    next(error);
  }
};

export const updateInquiryStatus = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const id = req.params["id"] as string;
    const { status } = req.body;

    if (!Object.values(InquiryStatus).includes(status)) {
      res.status(400).json({ success: false, message: "Invalid status" });
      return;
    }

    const existing = await prisma.inquiry.findUnique({ where: { id } });
    if (!existing) {
      res.status(404).json({ success: false, message: "Inquiry not found" });
      return;
    }

    const updated = await prisma.inquiry.update({
      where: { id },
      data: { status },
    });

    res.status(200).json({ success: true, data: updated });
  } catch (error) {
    next(error);
  }
};

export const deleteInquiry = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const id = req.params["id"] as string;

    const existing = await prisma.inquiry.findUnique({ where: { id } });
    if (!existing) {
      res.status(404).json({ success: false, message: "Inquiry not found" });
      return;
    }

    await prisma.inquiry.delete({ where: { id } });

    res.status(200).json({ success: true, message: "Inquiry deleted" });
  } catch (error) {
    next(error);
  }
};

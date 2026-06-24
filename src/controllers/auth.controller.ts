import { Request, Response, NextFunction } from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import prisma from "../config/db";
import { generateToken } from "../utils/jwt";
import { sendOtpEmail } from "../config/mailer";

// Basic login remains unchanged
export const login = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const schema = z.object({
      email: z.string().email(),
      password: z.string().min(1),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ success: false, message: "Invalid input" });
      return;
    }

    const { email, password } = parsed.data;

    const admin = await prisma.admin.findUnique({ where: { email } });
    if (!admin) {
      res.status(401).json({ success: false, message: "Invalid credentials" });
      return;
    }

    const isMatch = await bcrypt.compare(password, admin.password);
    if (!isMatch) {
      res.status(401).json({ success: false, message: "Invalid credentials" });
      return;
    }

    const token = generateToken({ id: admin.id, email: admin.email });

    res.status(200).json({
      success: true,
      data: {
        token,
        admin: { id: admin.id, email: admin.email },
      },
    });
  } catch (error) {
    next(error);
  }
};

export const me = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    res.status(200).json({
      success: true,
      data: req.user,
    });
  } catch (error) {
    next(error);
  }
};

export const forgotPassword = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const schema = z.object({
      email: z.string().email(),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ success: false, message: "Invalid input" });
      return;
    }

    const { email } = parsed.data;

    const admin = await prisma.admin.findUnique({ where: { email } });
    if (!admin) {
      res.status(200).json({ success: true, message: "If this email exists, an OTP has been sent" });
      return;
    }

    // Basic throttling: prevent new OTPs if an active one was requested less than 60s ago
    if (admin.otpExpiry && admin.otpExpiry > new Date(Date.now() + (parseInt(process.env.OTP_EXPIRES_IN_MINUTES || "5") * 60000) - 60000)) {
       res.status(429).json({ success: false, message: "Please wait before requesting another OTP" });
       return;
    }

    // Generate 6-digit OTP
    const rawOtp = Math.floor(100000 + Math.random() * 900000).toString();
    const hashedOtp = await bcrypt.hash(rawOtp, 10);
    
    const expiresInMins = parseInt(process.env.OTP_EXPIRES_IN_MINUTES || "5", 10);
    const expiry = new Date(Date.now() + expiresInMins * 60 * 1000);

    await prisma.admin.update({
      where: { id: admin.id },
      data: {
        otpCode: hashedOtp,
        otpExpiry: expiry,
        otpVerified: false,
        otpAttempts: 0 // Reset attempts on new request
      },
    });

    console.log(`\n=== DEVELOPMENT OTP: ${rawOtp} ===\n`);

    try {
      await sendOtpEmail(admin.email, rawOtp);
    } catch (emailError) {
      console.log("⚠️ Note: Email was not sent. Ensure SMTP is configured. Used console OTP for testing.");
    }

    res.status(200).json({ success: true, message: "If this email exists, an OTP has been sent" });
  } catch (error) {
    next(error);
  }
};

export const verifyOtp = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const schema = z.object({
      email: z.string().email(),
      otp: z.string().length(6),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ success: false, message: "Invalid input" });
      return;
    }

    const { email, otp } = parsed.data;

    const admin = await prisma.admin.findUnique({ where: { email } });
    if (!admin || !admin.otpCode || !admin.otpExpiry) {
      res.status(400).json({ success: false, message: "No OTP request found, please request a new one" });
      return;
    }

    if (admin.otpExpiry < new Date()) {
      res.status(400).json({ success: false, message: "OTP has expired, please request a new one" });
      return;
    }

    const isMatch = await bcrypt.compare(otp, admin.otpCode);
    
    if (!isMatch) {
      const newAttempts = admin.otpAttempts + 1;
      if (newAttempts >= 5) {
        // Invalidate OTP completely
        await prisma.admin.update({
          where: { id: admin.id },
          data: { otpCode: null, otpExpiry: null, otpAttempts: 0 }
        });
        res.status(429).json({ success: false, message: "Too many failed attempts, please request a new OTP" });
        return;
      }

      await prisma.admin.update({
        where: { id: admin.id },
        data: { otpAttempts: newAttempts }
      });
      res.status(400).json({ success: false, message: "Invalid OTP" });
      return;
    }

    // Success
    await prisma.admin.update({
      where: { id: admin.id },
      data: {
        otpVerified: true,
        otpAttempts: 0
      }
    });

    res.status(200).json({ success: true, message: "OTP verified, you may now reset your password" });
  } catch (error) {
    next(error);
  }
};

export const resetPassword = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const schema = z.object({
      email: z.string().email(),
      newPassword: z.string().min(8).regex(/[0-9]/, "Password must contain at least one number"),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ success: false, message: "Invalid input", errors: parsed.error.issues });
      return;
    }

    const { email, newPassword } = parsed.data;

    const admin = await prisma.admin.findUnique({ where: { email } });
    
    // Must be verified
    if (!admin || !admin.otpVerified) {
      res.status(403).json({ success: false, message: "OTP verification required before resetting password" });
      return;
    }

    const newHashedPassword = await bcrypt.hash(newPassword, 10);

    // Fully invalidate the OTP cycle
    await prisma.admin.update({
      where: { id: admin.id },
      data: {
        password: newHashedPassword,
        otpCode: null,
        otpExpiry: null,
        otpVerified: false,
        otpAttempts: 0,
      },
    });

    res.status(200).json({ success: true, message: "Password has been reset successfully" });
  } catch (error) {
    next(error);
  }
};

export const changePassword = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const schema = z.object({
      currentPassword: z.string().min(1),
      newPassword: z.string().min(8).regex(/[0-9]/, "Password must contain at least one number"),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ success: false, message: "Invalid input", errors: parsed.error.issues });
      return;
    }

    const { currentPassword, newPassword } = parsed.data;
    
    if (!req.user) {
      res.status(401).json({ success: false, message: "Unauthorized" });
      return;
    }

    const admin = await prisma.admin.findUnique({ where: { id: req.user.id } });
    if (!admin) {
      res.status(404).json({ success: false, message: "Admin not found" });
      return;
    }

    const isMatch = await bcrypt.compare(currentPassword, admin.password);
    if (!isMatch) {
      res.status(401).json({ success: false, message: "Current password is incorrect" });
      return;
    }

    const newHashedPassword = await bcrypt.hash(newPassword, 10);

    await prisma.admin.update({
      where: { id: admin.id },
      data: {
        password: newHashedPassword,
      },
    });

    res.status(200).json({ success: true, message: "Password updated successfully" });
  } catch (error) {
    next(error);
  }
};

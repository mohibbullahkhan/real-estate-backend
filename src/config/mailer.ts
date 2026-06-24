import nodemailer from "nodemailer";
import dotenv from "dotenv";

dotenv.config();

const transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST,
  port: parseInt(process.env.SMTP_PORT || "587", 10),
  auth: {
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS,
  },
});

export const sendOtpEmail = async (to: string, otp: string) => {
  const expiresIn = process.env.OTP_EXPIRES_IN_MINUTES || "5";
  const mailOptions = {
    from: process.env.SMTP_FROM || "Opygen Admin <no-reply@opygen.com>",
    to,
    subject: "Your Password Reset OTP",
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #e0e0e0; border-radius: 8px;">
        <h2 style="color: #333; text-align: center;">Password Reset Request</h2>
        <p style="color: #555; font-size: 16px;">You requested a password reset. Please use the following 6-digit One-Time Password (OTP) to proceed:</p>
        <div style="text-align: center; margin: 30px 0;">
          <span style="font-size: 32px; font-weight: bold; color: #4A90E2; letter-spacing: 5px; background-color: #f4f4f4; padding: 10px 20px; border-radius: 4px;">${otp}</span>
        </div>
        <p style="color: #555; font-size: 16px;">This OTP will expire in <strong>${expiresIn} minutes</strong>.</p>
        <p style="color: #888; font-size: 14px; margin-top: 40px; border-top: 1px solid #eee; padding-top: 20px;">If you did not request a password reset, please ignore this email or contact support if you have concerns.</p>
      </div>
    `,
  };

  await transporter.sendMail(mailOptions);
};

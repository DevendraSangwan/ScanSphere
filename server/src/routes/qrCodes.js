import { Router } from "express";
import rateLimit from "express-rate-limit";
import jwt from "jsonwebtoken";
import { z } from "zod";
import { requireAuth } from "../middleware/auth.js";
import QrCode from "../models/QrCode.js";
import { createSavedQrCode } from "../lib/qrCodes.js";
import { removePdfFile } from "../lib/pdfStorage.js";

const router = Router();
const passwordLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { error: "Too many password attempts. Try again later." }
});

const qrCodeSchema = z.object({
  type: z.enum(["url", "pdf"]),
  title: z.string().trim().min(1).max(120),
  destination: z.string().min(1).max(2048),
  accessMode: z.enum(["public", "password"]),
  password: z.string().min(6).max(72).optional(),
  publicOrigin: z.string().url(),
  fileId: z.string().regex(/^[A-Za-z0-9_-]{12}$/).optional()
});

function isHttpUrl(value) {
  try {
    return ["http:", "https:"].includes(new URL(value).protocol);
  } catch {
    return false;
  }
}

router.get("/", requireAuth, async (req, res, next) => {
  try {
    const qrCodes = await QrCode.find({ ownerId: req.user.id }).sort({ createdAt: -1 }).limit(200);
    res.json(qrCodes);
  } catch (error) {
    next(error);
  }
});

router.get("/public/:publicId", async (req, res, next) => {
  try {
    const qrCode = await QrCode.findOne({ publicId: req.params.publicId });
    if (!qrCode) return res.status(404).json({ error: "QR code not found" });
    res.json({
      title: qrCode.title,
      type: qrCode.type,
      accessMode: qrCode.accessMode,
      protected: qrCode.accessMode === "password",
      ...(qrCode.accessMode === "public" ? { url: qrCode.destination || qrCode.url } : {})
    });
  } catch (error) {
    next(error);
  }
});

router.post("/public/:publicId/verify", passwordLimiter, async (req, res, next) => {
  try {
    const qrCode = await QrCode.findOne({ publicId: req.params.publicId });
    if (!qrCode) return res.status(404).json({ error: "QR code not found" });
    if (qrCode.accessMode !== "password" || !qrCode.passwordHash) {
      return res.status(400).json({ error: "This QR code is not password protected" });
    }
    res.set("Cache-Control", "no-store");
    const password = typeof req.body.password === "string" ? req.body.password : "";
    if (!await bcrypt.compare(password, qrCode.passwordHash)) {
      return res.status(401).json({ error: "Incorrect password" });
    }

    if (qrCode.type === "pdf" && qrCode.fileId) {
      const token = jwt.sign(
        { fileId: qrCode.fileId, publicId: qrCode.publicId },
        process.env.JWT_SECRET,
        { expiresIn: "5m" }
      );
      const fileUrl = new URL(qrCode.destination);
      fileUrl.searchParams.set("token", token);
      return res.json({ url: fileUrl.href });
    }
    res.json({ url: qrCode.destination });
  } catch (error) {
    next(error);
  }
});

router.post("/", requireAuth, async (req, res, next) => {
  const parsed = qrCodeSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Provide a title, QR type, destination, and access mode" });
  const data = parsed.data;
  if (!isHttpUrl(data.destination) || !isHttpUrl(data.publicOrigin)) {
    return res.status(400).json({ error: "QR destinations must use http:// or https://" });
  }
  if (data.accessMode === "password" && !data.password) {
    return res.status(400).json({ error: "Set a password for a private QR code" });
  }
  if ((data.type === "pdf") !== Boolean(data.fileId)) {
    return res.status(400).json({ error: "A PDF QR code must reference an uploaded PDF" });
  }

  try {
    const qrCode = await createSavedQrCode({
      ownerId: req.user.id,
      type: data.type,
      title: data.title,
      destination: data.destination,
      accessMode: data.accessMode,
      password: data.password,
      publicOrigin: data.publicOrigin,
      fileId: data.fileId
    });
    res.status(201).json(qrCode);
  } catch (error) {
    next(error);
  }
});

router.delete("/:id", requireAuth, async (req, res, next) => {
  try {
    const qrCode = await QrCode.findOne({ _id: req.params.id, ownerId: req.user.id });
    if (!qrCode) return res.status(404).json({ error: "QR code not found" });
    if (qrCode.fileId) await removePdfFile(qrCode.fileId);
    await QrCode.deleteOne({ _id: qrCode._id });
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

export default router;

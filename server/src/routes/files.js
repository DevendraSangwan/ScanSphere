import { Router } from "express";
import jwt from "jsonwebtoken";
import { z } from "zod";
import { requireAuth } from "../middleware/auth.js";
import QrCode from "../models/QrCode.js";
import { getPdfPath, savePdfBuffer } from "../lib/pdfStorage.js";

const router = Router();
const maxFileBytes = 7 * 1024 * 1024;

router.post("/", requireAuth, async (req, res, next) => {
  const parsed = z.object({
    file: z.string().min(1).max(Math.ceil(maxFileBytes / 3) * 4)
  }).safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Provide a PDF file no larger than 7 MB" });
  }

  const buffer = Buffer.from(parsed.data.file, "base64");
  if (
    buffer.length === 0 ||
    buffer.length > maxFileBytes ||
    buffer.toString("base64") !== parsed.data.file ||
    buffer.subarray(0, 5).toString("ascii") !== "%PDF-"
  ) {
    return res.status(400).json({ error: "The uploaded file is not a valid PDF under 7 MB" });
  }

  try {
    const fileId = await savePdfBuffer(buffer);
    res.status(201).json({ fileId, path: `/api/files/${fileId}` });
  } catch (error) {
    next(error);
  }
});

router.get("/:fileId", async (req, res, next) => {
  if (!/^[A-Za-z0-9_-]{12}$/.test(req.params.fileId)) {
    return res.status(404).json({ error: "PDF not found" });
  }
  try {
    const qrCode = await QrCode.findOne({ fileId: req.params.fileId }) ||
      await QrCode.findOne({
        type: "pdf",
        url: { $regex: `/api/files/${req.params.fileId}(?:\\?.*)?$` }
      });
    if (!qrCode) return res.status(404).json({ error: "PDF not found" });
    if (qrCode.accessMode === "password") {
      const token = typeof req.query.token === "string" ? req.query.token : "";
      let payload;
      try { payload = jwt.verify(token, process.env.JWT_SECRET); }
      catch { return res.status(401).json({ error: "Unlock this PDF using its QR code first" }); }
      if (payload.fileId !== qrCode.fileId || payload.publicId !== qrCode.publicId) {
        return res.status(403).json({ error: "This PDF access link is invalid" });
      }
      res.set("Cache-Control", "private, no-store");
    }
    res.type("application/pdf");
    res.set("Content-Disposition", req.query.download === "1" ? 'attachment; filename="document.pdf"' : 'inline; filename="document.pdf"');
    res.set("X-Content-Type-Options", "nosniff");
    res.sendFile(getPdfPath(req.params.fileId), error => {
      if (error?.code === "ENOENT") return res.status(404).json({ error: "PDF not found" });
      if (error) next(error);
    });
  } catch (error) {
    next(error);
  }
});

export default router;

import { Router } from "express";
import bcrypt from "bcryptjs";
import { nanoid } from "nanoid";
import { z } from "zod";
import { requireAuth } from "../middleware/auth.js";
import Page from "../models/Page.js";
import ScanEvent from "../models/ScanEvent.js";
import FormSubmission from "../models/FormSubmission.js";
import { getFormDefinitionError, pageBlockSchema } from "../lib/formValidation.js";

const router = Router();
router.use(requireAuth);

function getBlockValidationError(blocks = []) {
  const formError = getFormDefinitionError(blocks);
  if (formError) return formError;
  for (const block of blocks) {
    if (block.type === "link" && block.url) {
      let url;
      try { url = new URL(block.url); } catch {}
      if (!url || !["http:", "https:", "mailto:", "tel:"].includes(url.protocol)) {
        return "Links must use http, https, mailto, or tel";
      }
    }
    if (block.type === "image" && block.content && !/^data:image\/(?:jpeg|png|webp|gif);base64,[a-zA-Z0-9+/]+=*$/.test(block.content)) {
      return "Uploaded images must be JPG, PNG, WEBP, or GIF files";
    }
    if (block.type === "image" && block.url) {
      let url;
      try { url = new URL(block.url); } catch {}
      if (!url || !["http:", "https:"].includes(url.protocol)) {
        return "Image URLs must start with http:// or https://";
      }
    }
  }
}

const pageSchema = z.object({
  title: z.string().min(1).max(120),
  description: z.string().max(500).optional(),
  blocks: z.array(pageBlockSchema).max(50).optional(),
  accessMode: z.enum(["public", "password"]).optional(),
  password: z.string().min(6).max(72).or(z.literal("")).optional(),
  status: z.enum(["draft", "published", "disabled"]).optional(),
  expiryAt: z.string().nullable().optional(),
  scanLimit: z.number().int().min(0).max(1000000).optional()
});

async function findOwnedPage(req, res) {
  const page = await Page.findOne({ _id: req.params.id, ownerId: req.user.id });
  if (!page) res.status(404).json({ error: "Page not found" });
  return page;
}

router.get("/my", async (req, res) => {
  const pages = await Page.find({ ownerId: req.user.id }).sort({ updatedAt: -1 });
  res.json(pages);
});

router.post("/", async (req, res) => {
  const parsed = pageSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });
  const data = parsed.data;
  const blockError = getBlockValidationError(data.blocks);
  if (blockError) return res.status(400).json({ error: blockError });
  if (data.accessMode === "password" && !data.password) {
    return res.status(400).json({ error: "A password is required for protected pages" });
  }
  const imageBytes = (data.blocks || []).reduce((total, block) => total + (block.type === "image" ? block.content.length : 0), 0);
  if (imageBytes > 8_000_000) return res.status(400).json({ error: "Uploaded images on a page must total 8 MB or less" });
  const pageData = {
    ownerId: req.user.id,
    publicId: nanoid(10),
    title: data.title,
    description: data.description || "",
    blocks: data.blocks || [],
    accessMode: data.accessMode || "public",
    status: data.status || "draft",
    expiryAt: data.expiryAt ? new Date(data.expiryAt) : undefined,
    scanLimit: data.scanLimit ?? 0
  };
  if (data.password) pageData.passwordHash = await bcrypt.hash(data.password, 12);
  const page = await Page.create(pageData);
  res.status(201).json(page);
});

router.get("/:id", async (req, res) => {
  const page = await findOwnedPage(req, res);
  if (page) res.json(page);
});

router.put("/:id", async (req, res) => {
  const parsed = pageSchema.partial().safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });
  const page = await findOwnedPage(req, res);
  if (!page) return;
  const data = parsed.data;
  const blockError = data.blocks ? getBlockValidationError(data.blocks) : null;
  if (blockError) return res.status(400).json({ error: blockError });
  if (data.accessMode === "password" && !data.password && !page.passwordHash) {
    return res.status(400).json({ error: "Set a password before protecting this page" });
  }
  const imageBlocks = data.blocks ?? page.blocks;
  const imageBytes = imageBlocks.reduce((total, block) => total + (block.type === "image" ? (block.content || "").length : 0), 0);
  if (imageBytes > 8_000_000) return res.status(400).json({ error: "Uploaded images on a page must total 8 MB or less" });
  if (data.password) page.passwordHash = await bcrypt.hash(data.password, 12);
  for (const key of ["title", "description", "blocks", "accessMode", "status", "scanLimit"]) {
    if (data[key] !== undefined) page[key] = data[key];
  }
  if (data.expiryAt !== undefined) page.expiryAt = data.expiryAt ? new Date(data.expiryAt) : undefined;
  await page.save();
  res.json(page);
});

router.delete("/:id", async (req, res) => {
  const page = await findOwnedPage(req, res);
  if (!page) return;
  await Page.deleteOne({ _id: page._id });
  await ScanEvent.deleteMany({ pageId: page._id });
  await FormSubmission.deleteMany({ pageId: page._id });
  res.json({ ok: true });
});

router.patch("/:id/status", async (req, res) => {
  const parsed = z.object({ status: z.enum(["draft", "published", "disabled"]) }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid status" });
  const page = await findOwnedPage(req, res);
  if (!page) return;
  page.status = parsed.data.status;
  await page.save();
  res.json(page);
});

router.get("/:id/analytics", async (req, res) => {
  const page = await findOwnedPage(req, res);
  if (!page) return;
  const events = await ScanEvent.find({ pageId: page._id }).sort({ scannedAt: -1 }).limit(200);
  const totals = events.reduce((acc, event) => {
    acc[event.outcome] = (acc[event.outcome] || 0) + 1;
    acc.total += 1;
    return acc;
  }, { total: 0 });
  res.json({ totals, events });
});

router.get("/:id/submissions", async (req, res, next) => {
  try {
    const page = await findOwnedPage(req, res);
    if (!page) return;
    const [submissions, total] = await Promise.all([
      FormSubmission.find({ pageId: page._id, ownerId: req.user.id }).sort({ createdAt: -1 }).limit(500),
      FormSubmission.countDocuments({ pageId: page._id, ownerId: req.user.id })
    ]);
    res.json({ submissions, total });
  } catch (error) {
    next(error);
  }
});

router.delete("/:id/submissions", async (req, res, next) => {
  try {
    const page = await findOwnedPage(req, res);
    if (!page) return;
    const result = await FormSubmission.deleteMany({ pageId: page._id, ownerId: req.user.id });
    res.json({ deletedCount: result.deletedCount });
  } catch (error) {
    next(error);
  }
});

export default router;
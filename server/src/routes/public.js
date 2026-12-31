import { Router } from "express";
import bcrypt from "bcryptjs";
import rateLimit from "express-rate-limit";
import jwt from "jsonwebtoken";
import { z } from "zod";
import Page from "../models/Page.js";
import ScanEvent from "../models/ScanEvent.js";
import FormSubmission from "../models/FormSubmission.js";
import { validateFormAnswers } from "../lib/formValidation.js";

const router = Router();
const passwordLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { error: "Too many password attempts. Try again later." }
});
const submissionLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { error: "Too many form submissions. Try again later." }
});

async function logEvent(page, outcome, req) {
  await ScanEvent.create({
    pageId: page._id,
    outcome,
    userAgentSummary: (req.headers["user-agent"] || "").slice(0, 160)
  });
}

router.get("/s/:publicId", async (req, res) => {
  const page = await Page.findOne({ publicId: req.params.publicId });
  if (!page) {
    return res.status(404).json({ error: "Page not found" });
  }
  if (page.status === "disabled") {
    await logEvent(page, "blocked", req);
    return res.status(410).json({ error: "This page is disabled" });
  }
  if (page.status !== "published") {
    return res.status(404).json({ error: "Page is not available" });
  }
  if (page.expiryAt && page.expiryAt <= new Date()) {
    await logEvent(page, "blocked", req);
    return res.status(410).json({ error: "This page has expired" });
  }
  if (page.scanLimit > 0) {
    const views = await ScanEvent.countDocuments({ pageId: page._id, outcome: "view" });
    if (views >= page.scanLimit) {
      await logEvent(page, "blocked", req);
      return res.status(410).json({ error: "This page has reached its scan limit" });
    }
  }
  if (page.accessMode === "password") {
    res.set("Cache-Control", "no-store");
    return res.json({ publicId: page.publicId, title: page.title, protected: true });
  }
  await logEvent(page, "view", req);
  const accessToken = jwt.sign({ publicId: page.publicId, accessMode: page.accessMode }, process.env.JWT_SECRET, { expiresIn: "2h" });
  res.set("Cache-Control", "no-store");
  res.json({ publicId: page.publicId, title: page.title, description: page.description, blocks: page.blocks, protected: false, accessToken });
});

router.post("/public/:publicId/submissions", submissionLimiter, async (req, res, next) => {
  const parsed = z.object({
    formIndex: z.number().int().min(0).max(49),
    answers: z.record(z.string(), z.unknown()).refine(answers => Object.keys(answers).length <= 20)
  }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Provide valid answers for this form" });

  try {
    const page = await Page.findOne({ publicId: req.params.publicId, status: "published" });
    if (!page) return res.status(404).json({ error: "Registration form is not available" });
    if (page.expiryAt && page.expiryAt <= new Date()) {
      return res.status(410).json({ error: "This registration form has expired" });
    }
    const block = page.blocks?.[parsed.data.formIndex];
    if (!block || !["registration", "form"].includes(block.type)) return res.status(404).json({ error: "This form is not available" });
    const accessToken = req.get("X-Page-Access") || "";
    let payload;
    try { payload = jwt.verify(accessToken, process.env.JWT_SECRET); }
    catch { return res.status(401).json({ error: "Open or unlock this page before submitting the form" }); }
    if (!payload || typeof payload !== "object" || payload.publicId !== page.publicId || payload.accessMode !== page.accessMode) {
      return res.status(403).json({ error: "This page access token is invalid" });
    }

    let answers;
    let fields;
    if (block.type === "registration") {
      const legacy = z.object({
        name: z.string().trim().min(1).max(120),
        age: z.number().int().min(1).max(120)
      }).safeParse(parsed.data.answers);
      if (!legacy.success) return res.status(400).json({ error: "Enter a name and an age from 1 to 120" });
      answers = legacy.data;
      fields = [
        { name: "name", label: "Full name", type: "short_text" },
        { name: "age", label: "Age", type: "number" }
      ];
    } else {
      const result = validateFormAnswers(block, parsed.data.answers);
      if (result.error) return res.status(400).json({ error: result.error });
      answers = result.answers;
      fields = result.fields.map(({ name, label, type }) => ({ name, label, type }));
    }

    await FormSubmission.create({
      pageId: page._id,
      ownerId: page.ownerId,
      formIndex: parsed.data.formIndex,
      formTitle: block.title || (block.type === "registration" ? "Registration" : "Form"),
      fields,
      answers,
      ...(block.type === "registration" ? { name: answers.name, age: answers.age } : {})
    });
    res.status(201).json({ ok: true });
  } catch (error) {
    next(error);
  }
});

router.post("/public/:publicId/verify", passwordLimiter, async (req, res) => {
  const page = await Page.findOne({ publicId: req.params.publicId });
  if (!page) return res.status(404).json({ error: "Page not found" });
  if (page.status === "disabled") return res.status(410).json({ error: "This page is disabled" });
  if (page.status !== "published") return res.status(404).json({ error: "Page not found" });
  if (page.expiryAt && page.expiryAt <= new Date()) {
    await logEvent(page, "blocked", req);
    return res.status(410).json({ error: "This page has expired" });
  }
  if (page.scanLimit > 0) {
    const views = await ScanEvent.countDocuments({ pageId: page._id, outcome: "view" });
    if (views >= page.scanLimit) {
      await logEvent(page, "blocked", req);
      return res.status(410).json({ error: "This page has reached its scan limit" });
    }
  }
  if (!page.passwordHash) return res.status(400).json({ error: "This page is not password protected" });
  const password = typeof req.body.password === "string" ? req.body.password : "";
  const valid = await bcrypt.compare(password, page.passwordHash);
  if (!valid) {
    await logEvent(page, "wrong_password", req);
    return res.status(401).json({ error: "Incorrect password" });
  }
  await logEvent(page, "view", req);
  const accessToken = jwt.sign({ publicId: page.publicId, accessMode: page.accessMode }, process.env.JWT_SECRET, { expiresIn: "2h" });
  res.set("Cache-Control", "no-store");
  res.json({ publicId: page.publicId, title: page.title, description: page.description, blocks: page.blocks, protected: false, accessToken });
});

export default router;
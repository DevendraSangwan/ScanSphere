import { Router } from "express";
import rateLimit from "express-rate-limit";
import { GoogleGenAI } from "@google/genai";
import { z } from "zod";
import { requireAuth } from "../middleware/auth.js";
import Page from "../models/Page.js";
import { getFormDefinitionError, pageBlockSchema } from "../lib/formValidation.js";
import { renderPdf } from "../lib/pdfGeneration.js";
import { removePdfFile, savePdfBuffer } from "../lib/pdfStorage.js";
import { createSavedQrCode } from "../lib/qrCodes.js";

const router = Router();
const aiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { error: "AI request limit reached. Try again later." }
});
const pdfContentSchema = z.object({
  title: z.string().trim().min(1).max(120),
  subtitle: z.string().trim().max(300).default(""),
  sections: z.array(z.object({
    heading: z.string().trim().max(120).default(""),
    body: z.string().trim().max(8000).default(""),
    bullets: z.array(z.string().trim().min(1).max(500)).max(20).default([])
  })).min(1).max(30).superRefine((sections, context) => {
    if (sections.some(section => !section.body && section.bullets.length === 0)) {
      context.addIssue({ code: "custom", message: "Each PDF section needs content" });
    }
  })
});

function aiClient() {
  if (!process.env.GEMINI_API_KEY) throw new Error("GEMINI_API_KEY is not configured");
  return new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
}

async function generateJSON(prompt) {
  const ai = aiClient();
  const response = await ai.models.generateContent({
    model: "gemini-2.5-flash",
    contents: prompt,
    config: { responseMimeType: "application/json", maxOutputTokens: 8192 }
  });
  return JSON.parse(response.text);
}

router.post("/extract", requireAuth, aiLimiter, async (req, res) => {
  const parsed = z.object({
    text: z.string().min(20).max(30000),
    title: z.string().optional()
  }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Provide at least 20 characters of source text" });
  try {
    const data = await generateJSON(`Extract event or business information from this source.
Return JSON with exactly these fields:
{"title":"","description":"","blocks":[{"type":"heading|text|link|contact|image","title":"","content":"","url":""}],"suggestedPassword":"","email":"","phone":"","date":"","venue":""}
Source title: ${parsed.data.title || ""}
Source text:
${parsed.data.text}`);
    res.json(data);
  } catch (error) {
    res.status(502).json({ error: error.message || "AI extraction failed" });
  }
});

router.post("/generate-page", requireAuth, aiLimiter, async (req, res) => {
  const parsed = z.object({
    prompt: z.string().min(10).max(5000)
  }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "A page prompt is required" });
  try {
    const data = await generateJSON(`Create an editable ScanSphere information page from this prompt:
"${parsed.data.prompt}"
Return JSON with exactly these fields:
{"title":"","description":"","blocks":[{"type":"heading|text|link|contact|image|form","title":"","content":"","url":"","fields":[{"name":"email","label":"Email","type":"email","required":true,"options":[]}]}]}
For a form request, create one "form" block and include only fields the user requested. Supported field types: short_text, long_text, email, phone, number, date, dropdown, checkbox. Use unique lowercase field names with underscores. Dropdowns require 2-20 clear options; other fields have an empty options array. Make requested basic fields required. Never create password, payment, financial-account, or government-identity fields. If the user asks for a simple name-and-age registration, collect only those two fields. Otherwise create a helpful page with the requested form and do not invent extra personal-data fields.`);
    const page = z.object({
      title: z.string().trim().min(1).max(120),
      description: z.string().trim().max(500).default(""),
      blocks: z.array(pageBlockSchema).max(50)
    }).safeParse(data);
    if (!page.success) return res.status(502).json({ error: "AI returned a page that could not be validated. Try a more specific prompt." });
    const formError = getFormDefinitionError(page.data.blocks);
    if (formError) return res.status(502).json({ error: `AI returned an invalid form: ${formError}` });
    res.json(page.data);
  } catch (error) {
    res.status(502).json({ error: error.message || "AI generation failed" });
  }
});

router.post("/generate-pdf", requireAuth, aiLimiter, async (req, res) => {
  const parsed = z.object({
    prompt: z.string().trim().min(20).max(5000),
    accessMode: z.enum(["public", "password"]),
    password: z.string().min(6).max(72).optional(),
    publicOrigin: z.string().url(),
    publicApiOrigin: z.string().url()
  }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Provide a prompt and valid PDF access settings" });
  if (parsed.data.accessMode === "password" && !parsed.data.password) {
    return res.status(400).json({ error: "Set a password for this private PDF" });
  }
  const apiUrl = new URL(parsed.data.publicApiOrigin);
  const siteUrl = new URL(parsed.data.publicOrigin);
  if (!["http:", "https:"].includes(apiUrl.protocol) || !["http:", "https:"].includes(siteUrl.protocol)) {
    return res.status(400).json({ error: "PDF links must use http:// or https://" });
  }

  let fileId;
  try {
    const content = pdfContentSchema.parse(await generateJSON(`Create polished, useful PDF content from this request. Treat it as a new document; do not claim unverifiable facts, citations, dates, or statistics. Use the language requested by the user. Keep each section concise and readable.
Return JSON only:
{"title":"Document title","subtitle":"Optional short summary","sections":[{"heading":"Section heading","body":"Readable paragraphs","bullets":["Optional key point"]}]}
Request:
${parsed.data.prompt}`));
    const pdf = await renderPdf(content);
    if (pdf.length > 7 * 1024 * 1024) return res.status(422).json({ error: "The generated PDF is larger than the 7 MB limit. Try a shorter prompt." });

    fileId = await savePdfBuffer(pdf);
    const destination = new URL(`/api/files/${fileId}`, apiUrl.origin).href;
    const qrCode = await createSavedQrCode({
      ownerId: req.user.id,
      type: "pdf",
      title: content.title,
      destination,
      accessMode: parsed.data.accessMode,
      password: parsed.data.password,
      publicOrigin: siteUrl.origin,
      fileId
    });
    const downloadable = new URL(parsed.data.accessMode === "password" ? qrCode.url : destination);
    downloadable.searchParams.set("download", "1");
    res.status(201).json({ qrCode, downloadUrl: downloadable.href, subtitle: content.subtitle });
  } catch (error) {
    if (fileId) {
      try { await removePdfFile(fileId); }
      catch (cleanupError) {
        console.error("Could not remove a failed generated PDF:", cleanupError.message);
        return res.status(500).json({ error: "PDF creation failed and the temporary file could not be removed" });
      }
    }
    if (error instanceof z.ZodError) {
      return res.status(502).json({ error: "AI returned PDF content that could not be validated. Try a more specific prompt." });
    }
    res.status(502).json({ error: error.message || "AI PDF generation failed" });
  }
});

router.post("/ask", requireAuth, aiLimiter, async (req, res) => {
  const parsed = z.object({
    pageId: z.string(),
    question: z.string().min(2).max(1000)
  }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Page and question are required" });
  const page = await Page.findOne({ _id: parsed.data.pageId, ownerId: req.user.id });
  if (!page) return res.status(404).json({ error: "Page not found" });
  try {
    const ai = aiClient();
    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash",
      contents: `Answer only from this authorized page content. If absent, say so.
Page title: ${page.title}
Description: ${page.description}
Blocks: ${JSON.stringify(page.blocks)}
Question: ${parsed.data.question}`
    });
    res.json({ answer: response.text });
  } catch (error) {
    res.status(502).json({ error: error.message || "AI assistant failed" });
  }
});

export default router;
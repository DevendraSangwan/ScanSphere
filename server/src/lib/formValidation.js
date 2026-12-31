import { z } from "zod";

export const formFieldSchema = z.object({
  name: z.string().regex(/^[a-z][a-z0-9_]{0,39}$/),
  label: z.string().trim().min(1).max(80),
  type: z.enum(["short_text", "long_text", "email", "phone", "number", "date", "dropdown", "checkbox"]),
  required: z.boolean().default(false),
  options: z.array(z.string().trim().min(1).max(80)).max(20).default([])
}).superRefine((field, context) => {
  if (field.type === "dropdown" && field.options.length < 2) {
    context.addIssue({ code: "custom", path: ["options"], message: "Dropdowns need at least two options" });
  }
  if (field.type !== "dropdown" && field.options.length > 0) {
    context.addIssue({ code: "custom", path: ["options"], message: "Only dropdown fields can have options" });
  }
});

export const pageBlockSchema = z.object({
  type: z.enum(["heading", "text", "link", "contact", "image", "registration", "form"]).default("text"),
  title: z.string().trim().max(120).optional().default(""),
  content: z.string().max(2_800_000).optional().default(""),
  url: z.string().max(2048).optional().default(""),
  fields: z.array(formFieldSchema).max(20).optional()
});

export function getFormDefinitionError(blocks = []) {
  for (const block of blocks) {
    if (block.type === "form") {
      if (!block.fields?.length) return "Forms must have at least one field";
      const fieldNames = block.fields.map(field => field.name);
      if (new Set(fieldNames).size !== fieldNames.length) return "Form field names must be unique";
    }
  }
}

function isBlank(value) {
  return value === undefined || value === null || (typeof value === "string" && value.trim() === "");
}

export function validateFormAnswers(block, rawAnswers) {
  if (!Array.isArray(block.fields) || block.fields.length === 0) {
    return { error: "This form is not configured correctly" };
  }
  if (!rawAnswers || typeof rawAnswers !== "object" || Array.isArray(rawAnswers)) {
    return { error: "Provide answers for this form" };
  }

  const allowedNames = new Set(block.fields.map(field => field.name));
  if (Object.keys(rawAnswers).some(name => !allowedNames.has(name))) {
    return { error: "This form contains an unexpected answer" };
  }

  const answers = {};
  for (const field of block.fields) {
    const value = rawAnswers[field.name];
    if (field.type === "checkbox") {
      if (value === undefined) {
        answers[field.name] = false;
        if (field.required) return { error: `${field.label} must be selected` };
      } else if (typeof value !== "boolean") {
        return { error: `${field.label} must be a checkbox value` };
      } else {
        answers[field.name] = value;
        if (field.required && !value) return { error: `${field.label} must be selected` };
      }
      continue;
    }

    if (isBlank(value)) {
      if (field.required) return { error: `${field.label} is required` };
      answers[field.name] = "";
      continue;
    }

    if (typeof value !== "string" && typeof value !== "number") {
      return { error: `Enter a valid value for ${field.label}` };
    }
    const text = String(value).trim();
    if (field.type === "short_text" || field.type === "long_text") {
      const maxLength = field.type === "short_text" ? 500 : 5000;
      if (text.length > maxLength) return { error: `${field.label} is too long` };
      answers[field.name] = text;
    } else if (field.type === "email") {
      const parsed = z.string().email().max(254).safeParse(text);
      if (!parsed.success) return { error: `Enter a valid email address for ${field.label}` };
      answers[field.name] = parsed.data;
    } else if (field.type === "phone") {
      const digits = text.replace(/\D/g, "");
      if (!/^[+]?[\d\s().-]{7,30}$/.test(text) || digits.length < 7 || digits.length > 20) {
        return { error: `Enter a valid phone number for ${field.label}` };
      }
      answers[field.name] = text;
    } else if (field.type === "number") {
      const number = Number(text);
      if (!Number.isFinite(number) || Math.abs(number) > 1_000_000_000_000) {
        return { error: `Enter a valid number for ${field.label}` };
      }
      answers[field.name] = number;
    } else if (field.type === "date") {
      const date = new Date(`${text}T00:00:00Z`);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(text) || Number.isNaN(date.valueOf()) || date.toISOString().slice(0, 10) !== text) {
        return { error: `Enter a valid date for ${field.label}` };
      }
      answers[field.name] = text;
    } else if (field.type === "dropdown") {
      if (!field.options.includes(text)) return { error: `Choose a valid option for ${field.label}` };
      answers[field.name] = text;
    }
  }
  return { answers, fields: block.fields };
}

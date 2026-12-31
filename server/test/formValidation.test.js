import assert from "node:assert/strict";
import test from "node:test";
import { getFormDefinitionError, pageBlockSchema, validateFormAnswers } from "../src/lib/formValidation.js";
import { renderPdf } from "../src/lib/pdfGeneration.js";

test("validates and normalizes dynamic form answers", () => {
  const block = {
    type: "form",
    fields: [
      { name: "email", label: "Email", type: "email", required: true, options: [] },
      { name: "seats", label: "Seats", type: "number", required: true, options: [] },
      { name: "meal", label: "Meal", type: "dropdown", required: true, options: ["Veg", "Vegan"] },
      { name: "agree", label: "Agree", type: "checkbox", required: true, options: [] }
    ]
  };
  const result = validateFormAnswers(block, {
    email: "  person@example.com ",
    seats: "3",
    meal: "Vegan",
    agree: true
  });

  assert.equal(result.error, undefined);
  assert.deepEqual(result.answers, {
    email: "person@example.com",
    seats: 3,
    meal: "Vegan",
    agree: true
  });
});

test("rejects unexpected fields and invalid dropdown choices", () => {
  const block = {
    type: "form",
    fields: [{ name: "choice", label: "Choice", type: "dropdown", required: true, options: ["One", "Two"] }]
  };

  assert.match(validateFormAnswers(block, { choice: "Other" }).error, /valid option/);
  assert.match(validateFormAnswers(block, { choice: "One", injected: true }).error, /unexpected answer/);
});

test("requires unique configured fields", () => {
  assert.equal(getFormDefinitionError([{ type: "form", fields: [] }]), "Forms must have at least one field");
  assert.equal(getFormDefinitionError([{ type: "form", fields: [
    { name: "email", label: "Email" },
    { name: "email", label: "Other email" }
  ] }]), "Form field names must be unique");
});

test("validates field definitions and required email answers", () => {
  const invalidDefinition = pageBlockSchema.safeParse({
    type: "form",
    fields: [{ name: "choice", label: "Choice", type: "dropdown", options: ["Only one"] }]
  });
  assert.equal(invalidDefinition.success, false);

  const result = validateFormAnswers({
    type: "form",
    fields: [{ name: "email", label: "Email", type: "email", required: true, options: [] }]
  }, { email: "not-an-email" });
  assert.match(result.error, /valid email/);
});

test("renders readable PDF bytes from generated content", async () => {
  const pdf = await renderPdf({
    title: "Test guide",
    subtitle: "Short overview",
    sections: [{ heading: "First steps", body: "A generated paragraph.", bullets: ["One useful point"] }]
  });

  assert.equal(pdf.subarray(0, 5).toString("ascii"), "%PDF-");
  assert.ok(pdf.length > 500);
});

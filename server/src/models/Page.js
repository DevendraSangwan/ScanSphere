import mongoose from "mongoose";

const blockSchema = new mongoose.Schema({
  type: { type: String, enum: ["heading", "text", "link", "contact", "image", "registration", "form"], default: "text" },
  title: String,
  content: String,
  url: String,
  fields: [{
    name: String,
    label: String,
    type: { type: String, enum: ["short_text", "long_text", "email", "phone", "number", "date", "dropdown", "checkbox"] },
    required: Boolean,
    options: [String]
  }]
}, { _id: false });

const pageSchema = new mongoose.Schema({
  ownerId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
  publicId: { type: String, required: true, unique: true, index: true },
  title: { type: String, required: true, trim: true },
  description: { type: String, default: "" },
  blocks: { type: [blockSchema], default: [] },
  accessMode: { type: String, enum: ["public", "password"], default: "public" },
  passwordHash: String,
  status: { type: String, enum: ["draft", "published", "disabled"], default: "draft" },
  expiryAt: Date,
  scanLimit: { type: Number, min: 0, default: 0 }
}, {
  timestamps: true,
  toJSON: {
    transform(_document, page) {
      page.hasPassword = Boolean(page.passwordHash);
      delete page.passwordHash;
      return page;
    }
  }
});

export default mongoose.model("Page", pageSchema);
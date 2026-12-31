import mongoose from "mongoose";

const scanEventSchema = new mongoose.Schema({
  pageId: { type: mongoose.Schema.Types.ObjectId, ref: "Page", required: true, index: true },
  scannedAt: { type: Date, default: Date.now, index: true },
  outcome: { type: String, enum: ["view", "wrong_password", "blocked", "not_found"], required: true },
  userAgentSummary: { type: String, default: "" }
}, { timestamps: false });

export default mongoose.model("ScanEvent", scanEventSchema);
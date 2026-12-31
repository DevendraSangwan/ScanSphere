import mongoose from "mongoose";

const qrCodeSchema = new mongoose.Schema({
  ownerId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
  type: { type: String, enum: ["url", "pdf"], required: true },
  title: { type: String, required: true, trim: true, maxlength: 120 },
  url: { type: String, required: true, maxlength: 2048 },
  destination: { type: String, maxlength: 2048 },
  publicId: { type: String, unique: true, sparse: true, index: true },
  fileId: { type: String, index: true },
  accessMode: { type: String, enum: ["public", "password"], default: "public" },
  passwordHash: String
}, {
  timestamps: true,
  toJSON: {
    transform(_document, qrCode) {
      delete qrCode.passwordHash;
      return qrCode;
    }
  }
});

export default mongoose.model("QrCode", qrCodeSchema);

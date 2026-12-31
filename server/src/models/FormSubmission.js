import mongoose from "mongoose";

const formSubmissionSchema = new mongoose.Schema({
  pageId: { type: mongoose.Schema.Types.ObjectId, ref: "Page", required: true, index: true },
  ownerId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
  formIndex: { type: Number, min: 0, required: true },
  formTitle: { type: String, trim: true, maxlength: 120 },
  fields: [{
    name: { type: String, required: true },
    label: { type: String, required: true },
    type: { type: String, required: true }
  }],
  answers: { type: mongoose.Schema.Types.Mixed, required: true },
  name: { type: String, trim: true, maxlength: 120 },
  age: { type: Number, min: 1, max: 120 }
}, { timestamps: true });

export default mongoose.model("FormSubmission", formSubmissionSchema);

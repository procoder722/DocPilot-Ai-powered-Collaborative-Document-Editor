import mongoose from "mongoose";

const collaboratorSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    email: { type: String, required: true, lowercase: true, trim: true },
    name: { type: String, trim: true, default: "" },
    role: { type: String, enum: ["editor", "viewer"], default: "editor" },
  },
  { _id: false }
);

const documentSchema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    title: { type: String, trim: true, maxlength: 120, default: "Untitled document" },
    content: { type: mongoose.Schema.Types.Mixed, required: true },
    collaborators: { type: [collaboratorSchema], default: [] },
    shareCode: { type: String, unique: true, sparse: true, index: true },
    publicAccess: { type: String, enum: ["none", "viewer", "editor"], default: "none" },
  },
  { timestamps: true, minimize: false }
);
documentSchema.index({ owner: 1, updatedAt: -1 });
documentSchema.index({ "collaborators.user": 1, updatedAt: -1 });

export const Doc = mongoose.models.Doc || mongoose.model("Doc", documentSchema);

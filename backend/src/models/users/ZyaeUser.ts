import { Schema, model } from "mongoose";

// Replaces the account record of the retired zyae auth service.
// Shape follows the schema attachSession used to read from the `zyaeauth` database.
const profileSchema = new Schema(
  {
    firstName: { type: String, required: true },
    lastName: { type: String },
    email: { type: String, required: true },
    thumbnail: { type: String, required: true },
  },
  { _id: false }
);

const authSchema = new Schema(
  {
    provider: { type: String, required: true, default: "google" },
    googleId: { type: String, required: true, index: true, unique: true },
  },
  { _id: false }
);

const metadataSchema = new Schema(
  {
    createdAt: {
      type: String,
      required: true,
      default: () => new Date().toISOString(),
    },
  },
  { _id: false }
);

const zyaeUserSchema = new Schema({
  profile: { type: profileSchema, required: true },
  auth: { type: authSchema, required: true },
  metadata: { type: metadataSchema, required: true, default: {} },
});

export const ZyaeUserModel = model("ZyaeUser", zyaeUserSchema);

import bcrypt from "bcryptjs";
import { nanoid } from "nanoid";
import QrCode from "../models/QrCode.js";

export async function createSavedQrCode({
  ownerId,
  type,
  title,
  destination,
  accessMode,
  password,
  publicOrigin,
  fileId
}) {
  const publicId = nanoid(12);
  const url = accessMode === "password"
    ? `${new URL(publicOrigin).origin}/q/${publicId}`
    : destination;
  return QrCode.create({
    ownerId,
    type,
    title,
    url,
    destination,
    publicId,
    fileId,
    accessMode,
    ...(password ? { passwordHash: await bcrypt.hash(password, 12) } : {})
  });
}

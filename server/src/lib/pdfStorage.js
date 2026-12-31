import { mkdir, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { nanoid } from "nanoid";

const serverDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../");
const uploadDirectory = path.resolve(process.env.UPLOAD_DIR || path.join(serverDirectory, "uploads"));
const fileIdPattern = /^[A-Za-z0-9_-]{12}$/;

export function getPdfPath(fileId) {
  if (!fileIdPattern.test(fileId)) throw new Error("Invalid PDF identifier");
  return path.join(uploadDirectory, `${fileId}.pdf`);
}

export async function savePdfBuffer(buffer) {
  const fileId = nanoid(12);
  await mkdir(uploadDirectory, { recursive: true });
  await writeFile(getPdfPath(fileId), buffer, { flag: "wx" });
  return fileId;
}

export async function removePdfFile(fileId) {
  if (!fileIdPattern.test(fileId)) return;
  try { await unlink(getPdfPath(fileId)); }
  catch (error) { if (error.code !== "ENOENT") throw error; }
}

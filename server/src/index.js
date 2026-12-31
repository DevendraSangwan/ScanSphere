import "dotenv/config";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import path from "node:path";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { connectDB } from "./config/db.js";
import authRoutes from "./routes/auth.js";
import pageRoutes from "./routes/pages.js";
import publicRoutes from "./routes/public.js";
import aiRoutes from "./routes/ai.js";
import fileRoutes from "./routes/files.js";
import qrCodeRoutes from "./routes/qrCodes.js";
const app = express();
const serverDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../");
const clientBuildDirectory = path.resolve(serverDirectory, "../client/dist");
const allowedOrigins = new Set([
  process.env.CLIENT_URL,
  "http://localhost:5173",
  "http://127.0.0.1:5173"
].filter(Boolean));

if (process.env.TRUST_PROXY === "true") app.set("trust proxy", 1);
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      imgSrc: ["'self'", "data:", "http:", "https:"],
      workerSrc: ["'self'", "blob:"]
    }
  }
}));
app.use((req, res, next) => {
  const requestOrigin = `${req.protocol}://${req.get("host")}`;
  cors({
    origin(origin, callback) {
      if (
        !origin ||
        origin === requestOrigin ||
        allowedOrigins.has(origin) ||
        /^http:\/\/(localhost|127\.0\.0\.1|192\.168\.[0-9.]+|172\.(1[6-9]|2[0-9]|3[01])\.[0-9.]+):5173$/.test(origin)
      ) return callback(null, true);
      callback(new Error("Origin not allowed"));
    }
  })(req, res, next);
});
app.use(express.json({ limit: "10mb" }));
app.get("/health", (_req, res) => res.json({ ok: true }));
app.use("/api/auth", authRoutes);
app.use("/api/pages", pageRoutes);
app.use("/api", publicRoutes);
app.use("/api/files", fileRoutes);
app.use("/api/qr-codes", qrCodeRoutes);
app.use("/api/ai", aiRoutes);
app.use("/api", (_req, res) => res.status(404).json({ error: "API route not found" }));
if (existsSync(clientBuildDirectory)) {
  app.use(express.static(clientBuildDirectory));
  app.get("*", (_req, res) => res.sendFile(path.join(clientBuildDirectory, "index.html")));
}

if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
  throw new Error("JWT_SECRET must be set to at least 32 characters");
}
connectDB(process.env.MONGODB_URI)
  .then(() => {
    app.listen(process.env.PORT || 5000, () =>
      console.log(`API running on :${process.env.PORT || 5000}`)
    );
  })
  .catch((error) => {
    console.error("Could not start ScanSphere:", error.message);
    process.exit(1);
  });

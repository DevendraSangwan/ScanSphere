import jwt from "jsonwebtoken";
export function requireAuth(req, res, next) {
  const token = (req.headers.authorization || "").startsWith("Bearer ")
    ? req.headers.authorization.slice(7) : null;
  if (!token) return res.status(401).json({ error: "Missing auth token" });
  try {
    const p = jwt.verify(token, process.env.JWT_SECRET);
    req.user = { id: p.sub, email: p.email };
    next();
  } catch { return res.status(401).json({ error: "Invalid or expired token" }); }
}

import jwt from "jsonwebtoken";
import { db } from "../db.js";

export function getJwtSecret() {
  return process.env.JWT_SECRET || "tieu-den-luca-dev-secret-change-in-production-2026";
}

export function signAuthToken(user) {
  return jwt.sign(
    {
      userId: user.id,
      username: user.username,
      role: user.role
    },
    getJwtSecret(),
    { expiresIn: "7d" }
  );
}

function loadActiveUserFromToken(token) {
  const payload = jwt.verify(token, getJwtSecret());
  const user = db
    .prepare(
      `SELECT id, username, email, phone, full_name, role, status, deleted_at
       FROM users
       WHERE id = ?`
    )
    .get(payload.userId);

  if (!user || user.deleted_at !== null || user.status !== "active") {
    return null;
  }
  return user;
}

export function requireAuth(req, res, next) {
  const header = req.headers.authorization || "";
  if (!header.startsWith("Bearer ")) {
    return res.status(401).json({
      status: 401,
      error: "Unauthorized",
      message: "Vui lòng đăng nhập để tiếp tục."
    });
  }

  const token = header.slice(7).trim();
  try {
    const user = loadActiveUserFromToken(token);
    if (!user) {
      return res.status(401).json({
        status: 401,
        error: "Unauthorized",
        message: "Tài khoản không hợp lệ hoặc chưa được kích hoạt."
      });
    }
    req.user = user;
    return next();
  } catch {
    return res.status(401).json({
      status: 401,
      error: "Unauthorized",
      message: "Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại."
    });
  }
}

export function optionalAuth(req, _res, next) {
  const header = req.headers.authorization || "";
  if (header.startsWith("Bearer ")) {
    const token = header.slice(7).trim();
    try {
      req.user = loadActiveUserFromToken(token);
    } catch {
      req.user = null;
    }
  } else {
    req.user = null;
  }
  return next();
}

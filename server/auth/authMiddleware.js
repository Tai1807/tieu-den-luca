import jwt from "jsonwebtoken";
import { supabase } from "../supabase.js";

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

async function loadActiveUserFromToken(token) {
  const payload = jwt.verify(token, getJwtSecret());
  const { data: user, error } = await supabase
    .from("users")
    .select("id, username, email, phone, full_name, role, status, deleted_at")
    .eq("id", payload.userId)
    .maybeSingle();

  if (error || !user || user.deleted_at !== null || user.status !== "active") {
    return null;
  }
  return user;
}

export async function requireAuth(req, res, next) {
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
    const user = await loadActiveUserFromToken(token);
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

export async function optionalAuth(req, _res, next) {
  const header = req.headers.authorization || "";
  if (header.startsWith("Bearer ")) {
    const token = header.slice(7).trim();
    try {
      req.user = await loadActiveUserFromToken(token);
    } catch {
      req.user = null;
    }
  } else {
    req.user = null;
  }
  return next();
}

export function requireAdmin(req, res, next) {
  if (!req.user || req.user.role !== "ADMIN") {
    return res.status(403).json({
      status: 403,
      error: "Forbidden",
      message: "Bạn không có quyền truy cập trang quản trị."
    });
  }
  return next();
}

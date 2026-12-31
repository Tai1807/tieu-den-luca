import express from "express";
import bcrypt from "bcryptjs";
import rateLimit from "express-rate-limit";
import { supabase } from "../supabase.js";
import { validatePasswordPolicy } from "./passwordPolicy.js";
import { loginAttemptService } from "./loginAttemptService.js";
import { issueOtp, verifyOtp, OtpPurpose } from "./otpService.js";
import { requireAuth, signAuthToken } from "./authMiddleware.js";

const router = express.Router();

const authRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (_req, res) => {
    res.status(429).json({
      status: 429,
      error: "Too Many Requests",
      message: "Bạn thao tác quá nhanh. Vui lòng thử lại sau 1 phút."
    });
  }
});

router.use(authRateLimiter);

function sendError(res, status, error, message, extra = {}) {
  return res.status(status).json({ status, error, message, ...extra });
}

// 1. POST /api/v1/auth/register -> Create inactive user + trigger REGISTER OTP
router.post("/register", async (req, res) => {
  try {
    const fullName = String(req.body?.fullName || "").trim();
    const username = String(req.body?.username || "").trim().toLowerCase();
    const email = String(req.body?.email || "").trim().toLowerCase();
    const phone = String(req.body?.phone || "").trim();
    const password = String(req.body?.password || "");

    if (!fullName || fullName.length < 2) {
      return sendError(res, 400, "Bad Request", "Vui lòng nhập họ tên hợp lệ.");
    }
    if (!/^[a-z0-9_.-]{3,30}$/.test(username)) {
      return sendError(
        res,
        400,
        "Bad Request",
        "Tên đăng nhập dài 3–30 ký tự, chỉ gồm chữ thường, số, dấu chấm, gạch dưới hoặc gạch ngang."
      );
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return sendError(res, 400, "Bad Request", "Email không đúng định dạng.");
    }

    const pwCheck = validatePasswordPolicy(password);
    if (!pwCheck.valid) {
      return sendError(res, 400, "Bad Request", pwCheck.message);
    }

    const { data: existingUsername } = await supabase
      .from("users")
      .select("id, status, deleted_at")
      .eq("username", username)
      .maybeSingle();

    if (existingUsername && existingUsername.status === "active" && !existingUsername.deleted_at) {
      return sendError(res, 409, "Conflict", "Tên đăng nhập đã được sử dụng.");
    }

    const { data: existingEmail } = await supabase
      .from("users")
      .select("id, status, deleted_at")
      .eq("email", email)
      .maybeSingle();

    if (existingEmail && existingEmail.status === "active" && !existingEmail.deleted_at) {
      return sendError(res, 409, "Conflict", "Email này đã được đăng ký.");
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const pendingUser = existingEmail || existingUsername;

    if (pendingUser && pendingUser.status === "inactive" && !pendingUser.deleted_at) {
      if (existingUsername && existingEmail && existingUsername.id !== existingEmail.id) {
        return sendError(
          res,
          409,
          "Conflict",
          "Tên đăng nhập hoặc email đang chờ kích hoạt ở tài khoản khác."
        );
      }
      const { error: updErr } = await supabase
        .from("users")
        .update({
          username,
          email,
          phone,
          full_name: fullName,
          password_hash: passwordHash,
          updated_at: new Date().toISOString()
        })
        .eq("id", pendingUser.id);
      if (updErr) throw new Error(updErr.message);
    } else {
      const { error: insErr } = await supabase.from("users").insert({
        username,
        email,
        phone,
        full_name: fullName,
        password_hash: passwordHash,
        role: "MEMBER",
        status: "inactive"
      });
      if (insErr) throw new Error(insErr.message);
    }

    const otpInfo = await issueOtp(email, OtpPurpose.REGISTER);

    return res.status(201).json({
      message: "Đăng ký thành công. Vui lòng nhập mã OTP 6 số để kích hoạt tài khoản.",
      username,
      email,
      status: "inactive",
      ...otpInfo
    });
  } catch (err) {
    return sendError(res, err.status || 500, "Registration Error", err.message || "Lỗi đăng ký.");
  }
});

// 2. POST /api/v1/auth/send-otp -> Send/resend REGISTER activation OTP
router.post("/send-otp", async (req, res) => {
  try {
    const target = String(req.body?.target || "").trim().toLowerCase();
    if (!target) {
      return sendError(res, 400, "Bad Request", "Vui lòng cung cấp email cần gửi OTP.");
    }

    const { data: user } = await supabase
      .from("users")
      .select("id, status, deleted_at")
      .eq("email", target)
      .maybeSingle();

    if (!user || user.deleted_at !== null) {
      return sendError(res, 404, "Not Found", "Không tìm thấy tài khoản với email này.");
    }
    if (user.status === "active") {
      return sendError(res, 409, "Conflict", "Tài khoản này đã được kích hoạt trước đó.");
    }

    const otpInfo = await issueOtp(target, OtpPurpose.REGISTER);
    return res.json({
      message: "Đã gửi lại mã OTP kích hoạt.",
      ...otpInfo
    });
  } catch (err) {
    return sendError(res, err.status || 500, "OTP Error", err.message || "Không thể gửi OTP.");
  }
});

// 3. POST /api/v1/auth/verify-otp -> Verify REGISTER OTP and activate account
router.post("/verify-otp", async (req, res) => {
  try {
    const target = String(req.body?.target || "").trim().toLowerCase();
    const code = String(req.body?.code || "").trim();

    if (!target || !code) {
      return sendError(res, 400, "Bad Request", "Vui lòng nhập đầy đủ email và mã OTP.");
    }

    const { data: user } = await supabase
      .from("users")
      .select("id, status, deleted_at")
      .eq("email", target)
      .maybeSingle();

    if (!user || user.deleted_at !== null) {
      return sendError(res, 404, "Not Found", "Không tìm thấy tài khoản.");
    }

    const verified = await verifyOtp(target, OtpPurpose.REGISTER, code);
    const { error: actErr } = await supabase
      .from("users")
      .update({ status: "active", updated_at: new Date().toISOString() })
      .eq("id", user.id);

    if (actErr) throw new Error(actErr.message);

    return res.json({
      target: verified.target,
      isVerified: true,
      message: "Kích hoạt tài khoản thành công! Bạn có thể đăng nhập ngay."
    });
  } catch (err) {
    return sendError(res, err.status || 400, "OTP Verification Error", err.message);
  }
});

// 4. POST /api/v1/auth/login -> Authenticate by username/email/phone + password
router.post("/login", async (req, res) => {
  try {
    const identifier = String(req.body?.identifier || req.body?.username || "").trim();
    const password = String(req.body?.password || "");

    if (!identifier || !password) {
      return sendError(res, 400, "Bad Request", "Vui lòng nhập tài khoản và mật khẩu.");
    }

    const lockCheck = loginAttemptService.checkBlocked(identifier);
    if (lockCheck.blocked) {
      return sendError(
        res,
        429,
        "Too Many Requests",
        `Bạn đã nhập sai quá 5 lần. Vui lòng thử lại sau ${lockCheck.remainingSeconds} giây.`,
        { remainingSeconds: lockCheck.remainingSeconds }
      );
    }

    const norm = identifier.toLowerCase();
    const { data: user } = await supabase
      .from("users")
      .select("id, username, email, phone, full_name, password_hash, role, status, deleted_at")
      .or(`username.eq.${norm},email.eq.${norm},phone.eq.${identifier}`)
      .limit(1)
      .maybeSingle();

    if (!user || user.deleted_at !== null) {
      loginAttemptService.recordFailure(identifier);
      return sendError(res, 401, "Unauthorized", "Tài khoản hoặc mật khẩu không chính xác.");
    }

    const passwordValid = await bcrypt.compare(password, user.password_hash);
    if (!passwordValid) {
      loginAttemptService.recordFailure(identifier);
      const afterFail = loginAttemptService.checkBlocked(identifier);
      if (afterFail.blocked) {
        return sendError(
          res,
          429,
          "Too Many Requests",
          `Bạn đã nhập sai 5 lần. Tài khoản tạm khóa trong ${afterFail.remainingSeconds} giây.`,
          { remainingSeconds: afterFail.remainingSeconds }
        );
      }
      return sendError(res, 401, "Unauthorized", "Tài khoản hoặc mật khẩu không chính xác.");
    }

    if (user.status !== "active") {
      return sendError(
        res,
        403,
        "Forbidden",
        "Tài khoản chưa kích hoạt OTP. Vui lòng xác thực email trước khi đăng nhập.",
        { requiresOtpActivation: true, email: user.email }
      );
    }

    loginAttemptService.reset(identifier);
    const token = signAuthToken(user);

    return res.json({
      token,
      tokenType: "Bearer",
      role: user.role,
      user: {
        id: user.id,
        username: user.username,
        email: user.email,
        phone: user.phone,
        fullName: user.full_name,
        role: user.role
      }
    });
  } catch (err) {
    return sendError(res, err.status || 500, "Login Error", err.message || "Lỗi đăng nhập.");
  }
});

// 5. GET /api/v1/auth/me -> Return current authenticated user from DB
router.get("/me", requireAuth, (req, res) => {
  return res.json({
    id: req.user.id,
    username: req.user.username,
    email: req.user.email,
    phone: req.user.phone,
    fullName: req.user.full_name,
    role: req.user.role
  });
});

// 6. POST /api/v1/auth/password/send-otp -> Send PASSWORD_RESET OTP
router.post("/password/send-otp", async (req, res) => {
  try {
    const email = String(req.body?.email || "").trim().toLowerCase();
    if (!email) {
      return sendError(res, 400, "Bad Request", "Vui lòng nhập email.");
    }

    const { data: user } = await supabase
      .from("users")
      .select("id, status, deleted_at")
      .eq("email", email)
      .maybeSingle();

    if (!user || user.deleted_at !== null || user.status !== "active") {
      return sendError(res, 404, "Not Found", "Không tìm thấy tài khoản đang hoạt động với email này.");
    }

    const otpInfo = await issueOtp(email, OtpPurpose.PASSWORD_RESET);
    return res.json({
      message: "Đã gửi mã OTP đặt lại mật khẩu.",
      ...otpInfo
    });
  } catch (err) {
    return sendError(res, err.status || 500, "Password Reset OTP Error", err.message);
  }
});

// 7. POST /api/v1/auth/password/reset -> Verify PASSWORD_RESET OTP + enforce PasswordPolicy
router.post("/password/reset", async (req, res) => {
  try {
    const email = String(req.body?.email || "").trim().toLowerCase();
    const code = String(req.body?.code || "").trim();
    const newPassword = String(req.body?.newPassword || "");

    const pwCheck = validatePasswordPolicy(newPassword);
    if (!pwCheck.valid) {
      return sendError(res, 400, "Bad Request", pwCheck.message);
    }

    const { data: user } = await supabase
      .from("users")
      .select("id, username, email, phone, status, deleted_at")
      .eq("email", email)
      .maybeSingle();

    if (!user || user.deleted_at !== null || user.status !== "active") {
      return sendError(res, 404, "Not Found", "Không tìm thấy tài khoản hợp lệ.");
    }

    await verifyOtp(email, OtpPurpose.PASSWORD_RESET, code);

    const passwordHash = await bcrypt.hash(newPassword, 10);
    const { error: updErr } = await supabase
      .from("users")
      .update({ password_hash: passwordHash, updated_at: new Date().toISOString() })
      .eq("id", user.id);

    if (updErr) throw new Error(updErr.message);

    loginAttemptService.reset(user.email);
    loginAttemptService.reset(user.username);
    if (user.phone) loginAttemptService.reset(user.phone);

    return res.json({
      message: "Đặt lại mật khẩu thành công! Bạn có thể đăng nhập với mật khẩu mới."
    });
  } catch (err) {
    return sendError(res, err.status || 400, "Password Reset Error", err.message);
  }
});

export default router;

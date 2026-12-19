import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import { db } from "../db.js";

export const OtpPurpose = {
  REGISTER: "REGISTER",
  PASSWORD_RESET: "PASSWORD_RESET",
  GOOGLE_ACTIVATION: "GOOGLE_ACTIVATION"
};

const OTP_EXPIRATION_MS = 5 * 60 * 1000; // 5 minutes
const RESEND_COOLDOWN_MS = 30 * 1000;    // 30 seconds
const MAX_VERIFY_ATTEMPTS = 3;

async function deliverOtpEmail(targetEmail, code, purpose) {
  const apiKey = process.env.RESEND_API_KEY;
  if (apiKey) {
    const from = process.env.RESEND_FROM || "Tiêu Đen Luca <onboarding@resend.dev>";
    const subject =
      purpose === OtpPurpose.PASSWORD_RESET
        ? "Mã OTP đặt lại mật khẩu - Tiêu Đen Luca"
        : "Mã OTP kích hoạt tài khoản - Tiêu Đen Luca";

    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        from,
        to: [targetEmail],
        subject,
        html: `<p>Mã OTP của bạn là: <strong style="font-size:20px;letter-spacing:3px">${code}</strong></p><p>Mã có hiệu lực trong 5 phút.</p>`
      })
    });

    if (!response.ok) {
      const text = await response.text();
      throw new Error(`Không thể gửi email OTP: ${text}`);
    }
    return;
  }

  // Fallback local/dev logger
  console.log(`[OTP][${purpose}] -> ${targetEmail}: ${code} (hết hạn sau 5 phút)`);
}

export async function issueOtp(target, purpose) {
  const normalizedTarget = String(target).trim().toLowerCase();
  const now = Date.now();

  const latest = db
    .prepare(
      `SELECT id, last_sent_at, consumed_at, expires_at
       FROM otp_challenges
       WHERE target = ? AND purpose = ?
       ORDER BY id DESC LIMIT 1`
    )
    .get(normalizedTarget, purpose);

  if (latest && !latest.consumed_at && now - latest.last_sent_at < RESEND_COOLDOWN_MS) {
    const waitSeconds = Math.ceil((RESEND_COOLDOWN_MS - (now - latest.last_sent_at)) / 1000);
    const err = new Error(`Vui lòng đợi ${waitSeconds} giây trước khi gửi lại mã OTP.`);
    err.status = 429;
    err.retryAfterSeconds = waitSeconds;
    throw err;
  }

  // Invalidate older unconsumed challenges for same (target, purpose)
  db.prepare(
    `UPDATE otp_challenges
     SET consumed_at = ?
     WHERE target = ? AND purpose = ? AND consumed_at IS NULL`
  ).run(now, normalizedTarget, purpose);

  const code = String(crypto.randomInt(100000, 1000000));
  const codeHash = await bcrypt.hash(code, 10);
  const expiresAt = now + OTP_EXPIRATION_MS;

  db.prepare(
    `INSERT INTO otp_challenges (target, purpose, code_hash, attempts, expires_at, last_sent_at)
     VALUES (?, ?, ?, 0, ?, ?)`
  ).run(normalizedTarget, purpose, codeHash, expiresAt, now);

  await deliverOtpEmail(normalizedTarget, code, purpose);

  const result = {
    target: normalizedTarget,
    expiresInMinutes: 5,
    resendCooldownSeconds: 30
  };

  if (process.env.DEV_EXPOSE_OTP === "true" && !process.env.RESEND_API_KEY) {
    result.debugOtp = code;
  }

  return result;
}

export async function verifyOtp(target, purpose, code) {
  const normalizedTarget = String(target).trim().toLowerCase();
  const cleanCode = String(code || "").trim();
  const now = Date.now();

  if (!/^\d{6}$/.test(cleanCode)) {
    const err = new Error("Mã OTP phải gồm đúng 6 chữ số.");
    err.status = 400;
    throw err;
  }

  const challenge = db
    .prepare(
      `SELECT id, code_hash, attempts, expires_at, consumed_at
       FROM otp_challenges
       WHERE target = ? AND purpose = ? AND consumed_at IS NULL
       ORDER BY id DESC LIMIT 1`
    )
    .get(normalizedTarget, purpose);

  if (!challenge) {
    const err = new Error("Không tìm thấy mã OTP hợp lệ. Vui lòng yêu cầu gửi lại mã mới.");
    err.status = 400;
    throw err;
  }

  if (challenge.expires_at <= now) {
    db.prepare(`UPDATE otp_challenges SET consumed_at = ? WHERE id = ?`).run(now, challenge.id);
    const err = new Error("Mã OTP đã hết hạn (quá 5 phút). Vui lòng gửi lại mã mới.");
    err.status = 400;
    throw err;
  }

  if (challenge.attempts >= MAX_VERIFY_ATTEMPTS) {
    db.prepare(`UPDATE otp_challenges SET consumed_at = ? WHERE id = ?`).run(now, challenge.id);
    const err = new Error("Bạn đã nhập sai OTP quá 3 lần. Vui lòng yêu cầu mã mới.");
    err.status = 400;
    throw err;
  }

  const matched = await bcrypt.compare(cleanCode, challenge.code_hash);
  if (!matched) {
    const nextAttempts = challenge.attempts + 1;
    if (nextAttempts >= MAX_VERIFY_ATTEMPTS) {
      db.prepare(`UPDATE otp_challenges SET attempts = ?, consumed_at = ? WHERE id = ?`).run(
        nextAttempts,
        now,
        challenge.id
      );
      const err = new Error("Mã OTP không đúng. Bạn đã sai 3 lần, mã đã bị vô hiệu hóa.");
      err.status = 400;
      throw err;
    }

    db.prepare(`UPDATE otp_challenges SET attempts = ? WHERE id = ?`).run(
      nextAttempts,
      challenge.id
    );
    const remaining = MAX_VERIFY_ATTEMPTS - nextAttempts;
    const err = new Error(`Mã OTP không đúng. Bạn còn ${remaining} lần thử.`);
    err.status = 400;
    throw err;
  }

  db.prepare(`UPDATE otp_challenges SET consumed_at = ? WHERE id = ?`).run(now, challenge.id);
  return { target: normalizedTarget, isVerified: true };
}

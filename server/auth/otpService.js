import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import { supabase } from "../supabase.js";

export const OtpPurpose = {
  REGISTER: "REGISTER",
  PASSWORD_RESET: "PASSWORD_RESET",
  GOOGLE_ACTIVATION: "GOOGLE_ACTIVATION"
};

const OTP_EXPIRATION_MS = 5 * 60 * 1000;
const RESEND_COOLDOWN_MS = 30 * 1000;
const MAX_VERIFY_ATTEMPTS = 3;

async function deliverOtpEmail(targetEmail, code, purpose) {
  const apiKey = process.env.RESEND_API_KEY;
  if (apiKey) {
    const from = process.env.RESEND_FROM || "Luca Select <onboarding@resend.dev>";
    const subject =
      purpose === OtpPurpose.PASSWORD_RESET
        ? "Mã OTP đặt lại mật khẩu - Luca Select"
        : "Mã OTP kích hoạt tài khoản - Luca Select";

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

  console.log(`[OTP][${purpose}] -> ${targetEmail}: ${code} (hết hạn sau 5 phút)`);
}

export async function issueOtp(target, purpose) {
  const normalizedTarget = String(target).trim().toLowerCase();
  const now = Date.now();

  const { data: latest, error: fetchErr } = await supabase
    .from("otp_challenges")
    .select("id, last_sent_at, consumed_at, expires_at")
    .eq("target", normalizedTarget)
    .eq("purpose", purpose)
    .order("id", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (fetchErr) throw new Error(fetchErr.message);

  if (latest && !latest.consumed_at && now - latest.last_sent_at < RESEND_COOLDOWN_MS) {
    const waitSeconds = Math.ceil((RESEND_COOLDOWN_MS - (now - latest.last_sent_at)) / 1000);
    const err = new Error(`Vui lòng đợi ${waitSeconds} giây trước khi gửi lại mã OTP.`);
    err.status = 429;
    err.retryAfterSeconds = waitSeconds;
    throw err;
  }

  await supabase
    .from("otp_challenges")
    .update({ consumed_at: now })
    .eq("target", normalizedTarget)
    .eq("purpose", purpose)
    .is("consumed_at", null);

  const code = String(crypto.randomInt(100000, 1000000));
  const codeHash = await bcrypt.hash(code, 10);
  const expiresAt = now + OTP_EXPIRATION_MS;

  const { error: insertErr } = await supabase.from("otp_challenges").insert({
    target: normalizedTarget,
    purpose,
    code_hash: codeHash,
    attempts: 0,
    expires_at: expiresAt,
    last_sent_at: now
  });

  if (insertErr) throw new Error(insertErr.message);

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

  const { data: challenge, error: fetchErr } = await supabase
    .from("otp_challenges")
    .select("id, code_hash, attempts, expires_at, consumed_at")
    .eq("target", normalizedTarget)
    .eq("purpose", purpose)
    .is("consumed_at", null)
    .order("id", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (fetchErr) throw new Error(fetchErr.message);

  if (!challenge) {
    const err = new Error("Không tìm thấy mã OTP hợp lệ. Vui lòng yêu cầu gửi lại mã mới.");
    err.status = 400;
    throw err;
  }

  if (challenge.expires_at <= now) {
    await supabase.from("otp_challenges").update({ consumed_at: now }).eq("id", challenge.id);
    const err = new Error("Mã OTP đã hết hạn (quá 5 phút). Vui lòng gửi lại mã mới.");
    err.status = 400;
    throw err;
  }

  if (challenge.attempts >= MAX_VERIFY_ATTEMPTS) {
    await supabase.from("otp_challenges").update({ consumed_at: now }).eq("id", challenge.id);
    const err = new Error("Bạn đã nhập sai OTP quá 3 lần. Vui lòng yêu cầu mã mới.");
    err.status = 400;
    throw err;
  }

  const matched = await bcrypt.compare(cleanCode, challenge.code_hash);
  if (!matched) {
    const nextAttempts = challenge.attempts + 1;
    if (nextAttempts >= MAX_VERIFY_ATTEMPTS) {
      await supabase
        .from("otp_challenges")
        .update({ attempts: nextAttempts, consumed_at: now })
        .eq("id", challenge.id);
      const err = new Error("Mã OTP không đúng. Bạn đã sai 3 lần, mã đã bị vô hiệu hóa.");
      err.status = 400;
      throw err;
    }

    await supabase
      .from("otp_challenges")
      .update({ attempts: nextAttempts })
      .eq("id", challenge.id);
    const remaining = MAX_VERIFY_ATTEMPTS - nextAttempts;
    const err = new Error(`Mã OTP không đúng. Bạn còn ${remaining} lần thử.`);
    err.status = 400;
    throw err;
  }

  await supabase.from("otp_challenges").update({ consumed_at: now }).eq("id", challenge.id);
  return { target: normalizedTarget, isVerified: true };
}

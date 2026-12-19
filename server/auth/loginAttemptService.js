const MAX_ATTEMPTS = 5;
const LOCKOUT_MS = 60 * 1000;
const MAX_CACHE_SIZE = 10_000;

class LoginAttemptService {
  constructor() {
    this.attempts = new Map();
  }

  normalize(identifier) {
    return String(identifier || "").trim().toLowerCase();
  }

  evictIfNeeded() {
    const now = Date.now();
    for (const [key, entry] of this.attempts.entries()) {
      if (entry.lockUntil && entry.lockUntil <= now && now - entry.updatedAt > LOCKOUT_MS) {
        this.attempts.delete(key);
      }
    }
    while (this.attempts.size >= MAX_CACHE_SIZE) {
      const oldestKey = this.attempts.keys().next().value;
      if (!oldestKey) break;
      this.attempts.delete(oldestKey);
    }
  }

  checkBlocked(identifier) {
    const key = this.normalize(identifier);
    const entry = this.attempts.get(key);
    if (!entry) return { blocked: false, remainingSeconds: 0 };

    const now = Date.now();
    if (entry.lockUntil && entry.lockUntil > now) {
      const remainingSeconds = Math.ceil((entry.lockUntil - now) / 1000);
      return { blocked: true, remainingSeconds };
    }

    if (entry.lockUntil && entry.lockUntil <= now) {
      this.attempts.delete(key);
    }
    return { blocked: false, remainingSeconds: 0 };
  }

  recordFailure(identifier) {
    const key = this.normalize(identifier);
    if (!key) return;
    this.evictIfNeeded();

    const now = Date.now();
    const existing = this.attempts.get(key) || { count: 0, lockUntil: 0, updatedAt: now };
    existing.count += 1;
    existing.updatedAt = now;

    if (existing.count >= MAX_ATTEMPTS) {
      existing.lockUntil = now + LOCKOUT_MS;
    }
    this.attempts.set(key, existing);
  }

  reset(identifier) {
    const key = this.normalize(identifier);
    this.attempts.delete(key);
  }
}

export const loginAttemptService = new LoginAttemptService();

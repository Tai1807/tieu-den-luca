export const PASSWORD_REGEX = /^(?=.*[A-Za-z])(?=.*\d)\S{8,50}$/;

export function validatePasswordPolicy(password) {
  if (typeof password !== "string" || !PASSWORD_REGEX.test(password)) {
    return {
      valid: false,
      message:
        "Mật khẩu phải dài 8–50 ký tự, có ít nhất 1 chữ cái và 1 chữ số, không chứa khoảng trắng."
    };
  }
  return { valid: true };
}

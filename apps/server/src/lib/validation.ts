const USERNAME_PATTERN = /^[a-zA-Z0-9_-]+$/;

export function isValidUsername(username: unknown): username is string {
  if (typeof username !== "string") return false;
  if (username.length < 3 || username.length > 32) return false;
  return USERNAME_PATTERN.test(username);
}

export function isValidPassword(password: unknown): password is string {
  if (typeof password !== "string") return false;
  return password.length >= 8 && password.length <= 72;
}

export function isValidDisplayName(displayName: unknown): displayName is string {
  if (typeof displayName !== "string") return false;
  return displayName.length >= 1 && displayName.length <= 50;
}

import jwt from "jsonwebtoken";

export interface AuthTokenPayload {
  id: string;
  username: string;
}

function getSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    throw new Error("JWT_SECRET is not set");
  }
  return secret;
}

export function signAuthToken(payload: AuthTokenPayload): string {
  return jwt.sign(payload, getSecret(), { expiresIn: "7d" });
}

export function verifyAuthToken(token: string): AuthTokenPayload {
  const decoded = jwt.verify(token, getSecret());
  if (typeof decoded === "string" || !("id" in decoded) || !("username" in decoded)) {
    throw new Error("Invalid token payload");
  }
  return { id: decoded.id as string, username: decoded.username as string };
}

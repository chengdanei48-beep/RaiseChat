import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { signAuthToken, verifyAuthToken } from "./jwt.js";

describe("signAuthToken / verifyAuthToken", () => {
  const originalSecret = process.env.JWT_SECRET;

  beforeEach(() => {
    process.env.JWT_SECRET = "test-secret";
  });

  afterEach(() => {
    process.env.JWT_SECRET = originalSecret;
  });

  it("署名したトークンを検証するとpayloadが取り出せる", () => {
    const token = signAuthToken({ id: "user-1", username: "alice" });
    const payload = verifyAuthToken(token);
    expect(payload).toEqual({ id: "user-1", username: "alice" });
  });

  it("不正なトークンは検証に失敗する", () => {
    expect(() => verifyAuthToken("invalid.token.value")).toThrow();
  });

  it("JWT_SECRET未設定の場合は署名時にエラーになる", () => {
    delete process.env.JWT_SECRET;
    expect(() => signAuthToken({ id: "user-1", username: "alice" })).toThrow(
      "JWT_SECRET is not set",
    );
  });
});

import type { NextFunction, Request, Response } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { signAuthToken } from "../lib/jwt.js";
import { authenticate } from "./auth.js";

function createMockRes() {
  const res: Partial<Response> = {};
  res.status = vi.fn().mockReturnValue(res);
  res.json = vi.fn().mockReturnValue(res);
  return res as Response;
}

describe("authenticate", () => {
  let next: NextFunction;

  beforeEach(() => {
    process.env.JWT_SECRET = "test-secret";
    next = vi.fn();
  });

  it("Authorizationヘッダーが無い場合は401", () => {
    const req = { headers: {} } as Request;
    const res = createMockRes();

    authenticate(req, res, next);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(next).not.toHaveBeenCalled();
  });

  it("Bearer形式でない場合は401", () => {
    const req = { headers: { authorization: "Basic abc" } } as Request;
    const res = createMockRes();

    authenticate(req, res, next);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(next).not.toHaveBeenCalled();
  });

  it("トークンが不正な場合は401", () => {
    const req = { headers: { authorization: "Bearer invalid" } } as Request;
    const res = createMockRes();

    authenticate(req, res, next);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(next).not.toHaveBeenCalled();
  });

  it("トークンが正しい場合はreq.userを設定してnextを呼ぶ", () => {
    const token = signAuthToken({ id: "user-1", username: "alice" });
    const req = { headers: { authorization: `Bearer ${token}` } } as Request;
    const res = createMockRes();

    authenticate(req, res, next);

    expect(req.user).toEqual({ id: "user-1", username: "alice" });
    expect(next).toHaveBeenCalledOnce();
    expect(res.status).not.toHaveBeenCalled();
  });
});

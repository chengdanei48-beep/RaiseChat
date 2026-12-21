import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, describe, expect, it } from "vitest";
import { createApp } from "../app.js";
import { prisma } from "../lib/prisma.js";

const app = createApp();
const createdUsernames: string[] = [];

function uniqueUsername() {
  const username = `test_${randomUUID().replace(/-/g, "").slice(0, 16)}`;
  createdUsernames.push(username);
  return username;
}

afterAll(async () => {
  await prisma.user.deleteMany({ where: { username: { in: createdUsernames } } });
  await prisma.$disconnect();
});

describe("POST /api/auth/register", () => {
  it("有効な入力で新規登録できる", async () => {
    const username = uniqueUsername();
    const res = await request(app)
      .post("/api/auth/register")
      .send({ username, password: "password123" });

    expect(res.status).toBe(201);
    expect(res.body.user).toMatchObject({ username, displayName: username });
    expect(res.body.user.id).toBeTypeOf("string");
  });

  it("ユーザーIDが重複している場合は409", async () => {
    const username = uniqueUsername();
    await request(app).post("/api/auth/register").send({ username, password: "password123" });

    const res = await request(app)
      .post("/api/auth/register")
      .send({ username, password: "password123" });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("USERNAME_TAKEN");
  });

  it("パスワードが短すぎる(不正形式)場合は400", async () => {
    const username = uniqueUsername();
    const res = await request(app)
      .post("/api/auth/register")
      .send({ username, password: "short" });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("INVALID_INPUT");
  });

  it("ユーザーIDに許可されない記号を含む場合は400", async () => {
    const res = await request(app)
      .post("/api/auth/register")
      .send({ username: "invalid username", password: "password123" });

    expect(res.status).toBe(400);
  });
});

describe("POST /api/auth/login", () => {
  it("正しいユーザーID・パスワードでログインできる", async () => {
    const username = uniqueUsername();
    await request(app).post("/api/auth/register").send({ username, password: "password123" });

    const res = await request(app)
      .post("/api/auth/login")
      .send({ username, password: "password123" });

    expect(res.status).toBe(200);
    expect(res.body.token).toBeTypeOf("string");
    expect(res.body.user.username).toBe(username);
  });

  it("パスワードが違う場合は401", async () => {
    const username = uniqueUsername();
    await request(app).post("/api/auth/register").send({ username, password: "password123" });

    const res = await request(app)
      .post("/api/auth/login")
      .send({ username, password: "wrongpassword" });

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("INVALID_CREDENTIALS");
  });

  it("存在しないユーザーIDの場合は401", async () => {
    const res = await request(app)
      .post("/api/auth/login")
      .send({ username: uniqueUsername(), password: "password123" });

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("INVALID_CREDENTIALS");
  });
});

describe("GET /api/auth/me", () => {
  it("有効なトークンでログイン中ユーザー情報を取得できる", async () => {
    const username = uniqueUsername();
    await request(app).post("/api/auth/register").send({ username, password: "password123" });
    const loginRes = await request(app)
      .post("/api/auth/login")
      .send({ username, password: "password123" });

    const res = await request(app)
      .get("/api/auth/me")
      .set("Authorization", `Bearer ${loginRes.body.token}`);

    expect(res.status).toBe(200);
    expect(res.body.user.username).toBe(username);
  });

  it("トークンが無い場合は401", async () => {
    const res = await request(app).get("/api/auth/me");
    expect(res.status).toBe(401);
  });
});

describe("POST /api/auth/logout", () => {
  it("有効なトークンでログアウトできる", async () => {
    const username = uniqueUsername();
    await request(app).post("/api/auth/register").send({ username, password: "password123" });
    const loginRes = await request(app)
      .post("/api/auth/login")
      .send({ username, password: "password123" });

    const res = await request(app)
      .post("/api/auth/logout")
      .set("Authorization", `Bearer ${loginRes.body.token}`);

    expect(res.status).toBe(204);
  });

  it("トークンが無い場合は401", async () => {
    const res = await request(app).post("/api/auth/logout");
    expect(res.status).toBe(401);
  });
});

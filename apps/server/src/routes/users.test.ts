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

async function registerAndLogin() {
  const username = uniqueUsername();
  await request(app).post("/api/auth/register").send({ username, password: "password123" });
  const res = await request(app)
    .post("/api/auth/login")
    .send({ username, password: "password123" });
  return { token: res.body.token as string, userId: res.body.user.id as string, username };
}

afterAll(async () => {
  await prisma.user.deleteMany({ where: { username: { in: createdUsernames } } });
  await prisma.$disconnect();
});

describe("GET /api/users/me", () => {
  it("自分のプロフィールを取得できる", async () => {
    const { token, userId, username } = await registerAndLogin();
    const res = await request(app).get("/api/users/me").set("Authorization", `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({
      id: userId,
      username,
      displayName: username,
      status: null,
      avatarUrl: null,
    });
  });

  it("未認証の場合は401", async () => {
    const res = await request(app).get("/api/users/me");
    expect(res.status).toBe(401);
  });
});

describe("PUT /api/users/me", () => {
  it("表示名・ステータス・アバターURLを更新できる", async () => {
    const { token } = await registerAndLogin();

    const res = await request(app)
      .put("/api/users/me")
      .set("Authorization", `Bearer ${token}`)
      .send({ displayName: "新しい名前", status: "取り込み中", avatarUrl: "https://example.com/a.png" });

    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({
      displayName: "新しい名前",
      status: "取り込み中",
      avatarUrl: "https://example.com/a.png",
    });
  });

  it("空文字を指定するとステータス・アバターURLがクリアされる", async () => {
    const { token } = await registerAndLogin();
    await request(app)
      .put("/api/users/me")
      .set("Authorization", `Bearer ${token}`)
      .send({ status: "取り込み中", avatarUrl: "https://example.com/a.png" });

    const res = await request(app)
      .put("/api/users/me")
      .set("Authorization", `Bearer ${token}`)
      .send({ status: "", avatarUrl: "" });

    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({ status: null, avatarUrl: null });
  });

  it("表示名が0文字の場合は400", async () => {
    const { token } = await registerAndLogin();
    const res = await request(app)
      .put("/api/users/me")
      .set("Authorization", `Bearer ${token}`)
      .send({ displayName: "" });
    expect(res.status).toBe(400);
  });

  it("アバターURLがhttp/https以外の場合は400", async () => {
    const { token } = await registerAndLogin();
    const res = await request(app)
      .put("/api/users/me")
      .set("Authorization", `Bearer ${token}`)
      .send({ avatarUrl: "ftp://example.com/a.png" });
    expect(res.status).toBe(400);
  });

  it("未認証の場合は401", async () => {
    const res = await request(app).put("/api/users/me").send({ displayName: "名無し" });
    expect(res.status).toBe(401);
  });
});

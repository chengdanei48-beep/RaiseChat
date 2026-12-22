import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, describe, expect, it } from "vitest";
import { createApp } from "../app.js";
import { prisma } from "../lib/prisma.js";

const app = createApp();
const createdUsernames: string[] = [];
const createdWorkspaceIds: string[] = [];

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
  await prisma.workspace.deleteMany({ where: { id: { in: createdWorkspaceIds } } });
  await prisma.user.deleteMany({ where: { username: { in: createdUsernames } } });
  await prisma.$disconnect();
});

describe("GET /api/search", () => {
  async function setupWorkspaceWithChannel(type: "public" | "private" = "public") {
    const { token: ownerToken } = await registerAndLogin();
    const wsRes = await request(app)
      .post("/api/workspaces")
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({ name: "検索テスト" });
    createdWorkspaceIds.push(wsRes.body.workspace.id);
    const workspaceId = wsRes.body.workspace.id;

    const chRes = await request(app)
      .post(`/api/workspaces/${workspaceId}/channels`)
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({ name: "general", type });

    return { ownerToken, workspaceId, channelId: chRes.body.channel.id as string };
  }

  it("キーワードに一致するメッセージを返す", async () => {
    const { ownerToken, workspaceId, channelId } = await setupWorkspaceWithChannel();

    await request(app)
      .post(`/api/channels/${channelId}/messages`)
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({ content: "こんにちは、検索対象のメッセージです" });
    await request(app)
      .post(`/api/channels/${channelId}/messages`)
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({ content: "関係ない内容" });

    const res = await request(app)
      .get("/api/search")
      .query({ workspaceId, q: "検索対象" })
      .set("Authorization", `Bearer ${ownerToken}`);

    expect(res.status).toBe(200);
    expect(res.body.results).toHaveLength(1);
    expect(res.body.results[0].message.content).toContain("検索対象");
    expect(res.body.results[0].channel).toMatchObject({ id: channelId, type: "public" });
  });

  it("キーワードに一致しない場合は空配列を返す", async () => {
    const { ownerToken, workspaceId, channelId } = await setupWorkspaceWithChannel();

    await request(app)
      .post(`/api/channels/${channelId}/messages`)
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({ content: "何かのメッセージ" });

    const res = await request(app)
      .get("/api/search")
      .query({ workspaceId, q: "存在しないキーワード12345" })
      .set("Authorization", `Bearer ${ownerToken}`);

    expect(res.status).toBe(200);
    expect(res.body.results).toEqual([]);
  });

  it("アクセス権の無いプライベートチャンネルのメッセージはヒットしない", async () => {
    const { ownerToken, workspaceId, channelId } = await setupWorkspaceWithChannel("private");
    const { token: outsiderToken, userId: outsiderUserId } = await registerAndLogin();
    await prisma.workspaceMember.create({
      data: { workspaceId, userId: outsiderUserId, role: "member" },
    });

    await request(app)
      .post(`/api/channels/${channelId}/messages`)
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({ content: "プライベートな秘密の内容" });

    const res = await request(app)
      .get("/api/search")
      .query({ workspaceId, q: "秘密" })
      .set("Authorization", `Bearer ${outsiderToken}`);

    expect(res.status).toBe(200);
    expect(res.body.results).toEqual([]);
  });

  it("ワークスペースのメンバーでない場合は403", async () => {
    const { workspaceId } = await setupWorkspaceWithChannel();
    const { token: outsiderToken } = await registerAndLogin();

    const res = await request(app)
      .get("/api/search")
      .query({ workspaceId, q: "何か" })
      .set("Authorization", `Bearer ${outsiderToken}`);

    expect(res.status).toBe(403);
  });

  it("ワークスペースが存在しない場合は404", async () => {
    const { token } = await registerAndLogin();

    const res = await request(app)
      .get("/api/search")
      .query({ workspaceId: randomUUID(), q: "何か" })
      .set("Authorization", `Bearer ${token}`);

    expect(res.status).toBe(404);
  });

  it("qが空の場合は400", async () => {
    const { ownerToken, workspaceId } = await setupWorkspaceWithChannel();

    const res = await request(app)
      .get("/api/search")
      .query({ workspaceId, q: "" })
      .set("Authorization", `Bearer ${ownerToken}`);

    expect(res.status).toBe(400);
  });

  it("qが201文字以上の場合は400", async () => {
    const { ownerToken, workspaceId } = await setupWorkspaceWithChannel();

    const res = await request(app)
      .get("/api/search")
      .query({ workspaceId, q: "あ".repeat(201) })
      .set("Authorization", `Bearer ${ownerToken}`);

    expect(res.status).toBe(400);
  });

  it("workspaceIdが無い場合は400", async () => {
    const { token } = await registerAndLogin();

    const res = await request(app)
      .get("/api/search")
      .query({ q: "何か" })
      .set("Authorization", `Bearer ${token}`);

    expect(res.status).toBe(400);
  });

  it("未認証の場合は401", async () => {
    const res = await request(app).get("/api/search").query({ workspaceId: randomUUID(), q: "何か" });
    expect(res.status).toBe(401);
  });
});

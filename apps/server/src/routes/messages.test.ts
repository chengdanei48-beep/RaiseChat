import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createApp } from "../app.js";
import { prisma } from "../lib/prisma.js";

const app = createApp();
const createdUsernames: string[] = [];
const createdWorkspaceIds: string[] = [];

// isValidAttachmentUrl(lib/validation.ts)はCLOUDINARY_CLOUD_NAMEを使ってURLを検証するため、
// 実行環境の.env.localの値に依存しないよう固定値をスタブする
beforeAll(() => {
  vi.stubEnv("CLOUDINARY_CLOUD_NAME", "demo");
});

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

async function createWorkspaceWithChannel(token: string) {
  const wsRes = await request(app)
    .post("/api/workspaces")
    .set("Authorization", `Bearer ${token}`)
    .send({ name: `ws_${randomUUID().slice(0, 8)}` });
  createdWorkspaceIds.push(wsRes.body.workspace.id);

  const chRes = await request(app)
    .post(`/api/workspaces/${wsRes.body.workspace.id}/channels`)
    .set("Authorization", `Bearer ${token}`)
    .send({ name: "general", type: "public" });

  return { workspaceId: wsRes.body.workspace.id, channelId: chRes.body.channel.id as string };
}

afterAll(async () => {
  vi.unstubAllEnvs();
  await prisma.workspace.deleteMany({ where: { id: { in: createdWorkspaceIds } } });
  await prisma.user.deleteMany({ where: { username: { in: createdUsernames } } });
  await prisma.$disconnect();
});

describe("POST /api/channels/:channelId/messages", () => {
  it("メッセージを送信してDBに保存できる", async () => {
    const { token, userId } = await registerAndLogin();
    const { channelId } = await createWorkspaceWithChannel(token);

    const res = await request(app)
      .post(`/api/channels/${channelId}/messages`)
      .set("Authorization", `Bearer ${token}`)
      .send({ content: "こんにちは" });

    expect(res.status).toBe(201);
    expect(res.body.message).toMatchObject({ channelId, userId, content: "こんにちは" });

    const saved = await prisma.message.findUnique({ where: { id: res.body.message.id } });
    expect(saved?.content).toBe("こんにちは");
  });

  it("本文が空の場合は400", async () => {
    const { token } = await registerAndLogin();
    const { channelId } = await createWorkspaceWithChannel(token);

    const res = await request(app)
      .post(`/api/channels/${channelId}/messages`)
      .set("Authorization", `Bearer ${token}`)
      .send({ content: "" });

    expect(res.status).toBe(400);
  });

  it("ワークスペースのメンバーでない場合は403", async () => {
    const { token: ownerToken } = await registerAndLogin();
    const { channelId } = await createWorkspaceWithChannel(ownerToken);

    const { token: otherToken } = await registerAndLogin();
    const res = await request(app)
      .post(`/api/channels/${channelId}/messages`)
      .set("Authorization", `Bearer ${otherToken}`)
      .send({ content: "部外者です" });

    expect(res.status).toBe(403);
  });

  it("添付がある場合は本文が空でも送信できる(F-015)", async () => {
    const { token, userId } = await registerAndLogin();
    const { channelId } = await createWorkspaceWithChannel(token);

    const res = await request(app)
      .post(`/api/channels/${channelId}/messages`)
      .set("Authorization", `Bearer ${token}`)
      .send({
        content: "",
        attachment: { url: "https://res.cloudinary.com/demo/image/upload/v1/sample.png", fileType: "image" },
      });

    expect(res.status).toBe(201);
    expect(res.body.message).toMatchObject({ channelId, userId, content: "" });
    expect(res.body.message.attachments).toEqual([
      { url: "https://res.cloudinary.com/demo/image/upload/v1/sample.png", fileType: "image" },
    ]);
  });

  it("添付のURLがCloudinary以外の場合は400", async () => {
    const { token } = await registerAndLogin();
    const { channelId } = await createWorkspaceWithChannel(token);

    const res = await request(app)
      .post(`/api/channels/${channelId}/messages`)
      .set("Authorization", `Bearer ${token}`)
      .send({ content: "", attachment: { url: "https://evil.example.com/a.png", fileType: "image" } });

    expect(res.status).toBe(400);
  });

  it("添付のfileTypeが不正な場合は400", async () => {
    const { token } = await registerAndLogin();
    const { channelId } = await createWorkspaceWithChannel(token);

    const res = await request(app)
      .post(`/api/channels/${channelId}/messages`)
      .set("Authorization", `Bearer ${token}`)
      .send({
        content: "",
        attachment: { url: "https://res.cloudinary.com/demo/image/upload/v1/sample.png", fileType: "pdf" },
      });

    expect(res.status).toBe(400);
  });

  it("存在しないチャンネルの場合は404", async () => {
    const { token } = await registerAndLogin();
    const res = await request(app)
      .post(`/api/channels/${randomUUID()}/messages`)
      .set("Authorization", `Bearer ${token}`)
      .send({ content: "存在しない" });

    expect(res.status).toBe(404);
  });

  it("未認証の場合は401", async () => {
    const { token } = await registerAndLogin();
    const { channelId } = await createWorkspaceWithChannel(token);

    const res = await request(app)
      .post(`/api/channels/${channelId}/messages`)
      .send({ content: "無認証" });

    expect(res.status).toBe(401);
  });

  it("同じチャンネルにアクセスできるユーザーをメンションすると保存される", async () => {
    const { token: ownerToken } = await registerAndLogin();
    const { workspaceId, channelId } = await createWorkspaceWithChannel(ownerToken);

    const { token: memberToken, userId: memberId, username: memberUsername } =
      await registerAndLogin();
    await request(app)
      .post("/api/invitations")
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({ workspaceId, invitedUsername: memberUsername });
    const invitations = await request(app)
      .get("/api/invitations")
      .set("Authorization", `Bearer ${memberToken}`);
    await request(app)
      .post(`/api/invitations/${invitations.body.invitations[0].id}/accept`)
      .set("Authorization", `Bearer ${memberToken}`);

    const res = await request(app)
      .post(`/api/channels/${channelId}/messages`)
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({ content: `@${memberUsername} よろしく` });

    const mentions = await prisma.mention.findMany({ where: { messageId: res.body.message.id } });
    expect(mentions.map((m) => m.mentionedUserId)).toEqual([memberId]);
  });

  it("チャンネルにアクセスできないユーザーをメンションしても保存されない", async () => {
    const { token: ownerToken } = await registerAndLogin();
    const { channelId } = await createWorkspaceWithChannel(ownerToken);
    const { username: outsiderUsername } = await registerAndLogin();

    const res = await request(app)
      .post(`/api/channels/${channelId}/messages`)
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({ content: `@${outsiderUsername} よろしく` });

    const mentions = await prisma.mention.findMany({ where: { messageId: res.body.message.id } });
    expect(mentions).toEqual([]);
  });
});

describe("GET /api/channels/:channelId/messages", () => {
  it("送信したメッセージを時系列順に取得できる", async () => {
    const { token } = await registerAndLogin();
    const { channelId } = await createWorkspaceWithChannel(token);

    await request(app)
      .post(`/api/channels/${channelId}/messages`)
      .set("Authorization", `Bearer ${token}`)
      .send({ content: "1件目" });
    await request(app)
      .post(`/api/channels/${channelId}/messages`)
      .set("Authorization", `Bearer ${token}`)
      .send({ content: "2件目" });

    const res = await request(app)
      .get(`/api/channels/${channelId}/messages`)
      .set("Authorization", `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.messages.map((m: { content: string }) => m.content)).toEqual([
      "1件目",
      "2件目",
    ]);
  });

  it("ワークスペースのメンバーでない場合は403", async () => {
    const { token: ownerToken } = await registerAndLogin();
    const { channelId } = await createWorkspaceWithChannel(ownerToken);

    const { token: otherToken } = await registerAndLogin();
    const res = await request(app)
      .get(`/api/channels/${channelId}/messages`)
      .set("Authorization", `Bearer ${otherToken}`);

    expect(res.status).toBe(403);
  });

  it("afterを指定すると、それより後のメッセージだけを時系列順に取得できる(再接続時の取りこぼし補完)", async () => {
    const { token } = await registerAndLogin();
    const { channelId } = await createWorkspaceWithChannel(token);

    const first = await request(app)
      .post(`/api/channels/${channelId}/messages`)
      .set("Authorization", `Bearer ${token}`)
      .send({ content: "1件目" });
    await request(app)
      .post(`/api/channels/${channelId}/messages`)
      .set("Authorization", `Bearer ${token}`)
      .send({ content: "2件目" });
    await request(app)
      .post(`/api/channels/${channelId}/messages`)
      .set("Authorization", `Bearer ${token}`)
      .send({ content: "3件目" });

    const res = await request(app)
      .get(`/api/channels/${channelId}/messages`)
      .query({ after: first.body.message.createdAt })
      .set("Authorization", `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.messages.map((m: { content: string }) => m.content)).toEqual([
      "2件目",
      "3件目",
    ]);
  });

  it("afterを指定している場合、beforeの形式が不正でも無視されて200になる", async () => {
    const { token } = await registerAndLogin();
    const { channelId } = await createWorkspaceWithChannel(token);

    const first = await request(app)
      .post(`/api/channels/${channelId}/messages`)
      .set("Authorization", `Bearer ${token}`)
      .send({ content: "1件目" });

    const res = await request(app)
      .get(`/api/channels/${channelId}/messages`)
      .query({ after: first.body.message.createdAt, before: "not-a-date" })
      .set("Authorization", `Bearer ${token}`);

    expect(res.status).toBe(200);
  });

  it("afterの形式が不正な場合は400", async () => {
    const { token } = await registerAndLogin();
    const { channelId } = await createWorkspaceWithChannel(token);

    const res = await request(app)
      .get(`/api/channels/${channelId}/messages`)
      .query({ after: "not-a-date" })
      .set("Authorization", `Bearer ${token}`);

    expect(res.status).toBe(400);
  });

  it("スレッド返信は一覧に含まれず、親メッセージのreplyCountに反映される", async () => {
    const { token } = await registerAndLogin();
    const { channelId } = await createWorkspaceWithChannel(token);

    const parent = await request(app)
      .post(`/api/channels/${channelId}/messages`)
      .set("Authorization", `Bearer ${token}`)
      .send({ content: "親メッセージ" });

    await request(app)
      .post(`/api/channels/${channelId}/messages/${parent.body.message.id}/replies`)
      .set("Authorization", `Bearer ${token}`)
      .send({ content: "返信1" });

    const res = await request(app)
      .get(`/api/channels/${channelId}/messages`)
      .set("Authorization", `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.messages).toHaveLength(1);
    expect(res.body.messages[0]).toMatchObject({ content: "親メッセージ", replyCount: 1 });
  });
});

describe("GET /api/channels/:channelId/messages/:parentId/replies", () => {
  it("親メッセージと返信一覧を時系列順に取得できる", async () => {
    const { token } = await registerAndLogin();
    const { channelId } = await createWorkspaceWithChannel(token);

    const parent = await request(app)
      .post(`/api/channels/${channelId}/messages`)
      .set("Authorization", `Bearer ${token}`)
      .send({ content: "親メッセージ" });
    const parentId = parent.body.message.id as string;

    await request(app)
      .post(`/api/channels/${channelId}/messages/${parentId}/replies`)
      .set("Authorization", `Bearer ${token}`)
      .send({ content: "返信1" });
    await request(app)
      .post(`/api/channels/${channelId}/messages/${parentId}/replies`)
      .set("Authorization", `Bearer ${token}`)
      .send({ content: "返信2" });

    const res = await request(app)
      .get(`/api/channels/${channelId}/messages/${parentId}/replies`)
      .set("Authorization", `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.parentMessage).toMatchObject({ id: parentId, replyCount: 2 });
    expect(res.body.replies.map((r: { content: string }) => r.content)).toEqual([
      "返信1",
      "返信2",
    ]);
  });

  it("親メッセージ自身が返信の場合は400", async () => {
    const { token } = await registerAndLogin();
    const { channelId } = await createWorkspaceWithChannel(token);

    const parent = await request(app)
      .post(`/api/channels/${channelId}/messages`)
      .set("Authorization", `Bearer ${token}`)
      .send({ content: "親メッセージ" });
    const reply = await request(app)
      .post(`/api/channels/${channelId}/messages/${parent.body.message.id}/replies`)
      .set("Authorization", `Bearer ${token}`)
      .send({ content: "返信1" });

    const res = await request(app)
      .get(`/api/channels/${channelId}/messages/${reply.body.message.id}/replies`)
      .set("Authorization", `Bearer ${token}`);

    expect(res.status).toBe(400);
  });

  it("存在しない親メッセージの場合は404", async () => {
    const { token } = await registerAndLogin();
    const { channelId } = await createWorkspaceWithChannel(token);

    const res = await request(app)
      .get(`/api/channels/${channelId}/messages/${randomUUID()}/replies`)
      .set("Authorization", `Bearer ${token}`);

    expect(res.status).toBe(404);
  });

  it("ワークスペースのメンバーでない場合は403", async () => {
    const { token: ownerToken } = await registerAndLogin();
    const { channelId } = await createWorkspaceWithChannel(ownerToken);
    const parent = await request(app)
      .post(`/api/channels/${channelId}/messages`)
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({ content: "親メッセージ" });

    const { token: otherToken } = await registerAndLogin();
    const res = await request(app)
      .get(`/api/channels/${channelId}/messages/${parent.body.message.id}/replies`)
      .set("Authorization", `Bearer ${otherToken}`);

    expect(res.status).toBe(403);
  });
});

describe("POST /api/channels/:channelId/messages/:parentId/replies", () => {
  it("返信を送信してDBに保存できる", async () => {
    const { token, userId } = await registerAndLogin();
    const { channelId } = await createWorkspaceWithChannel(token);
    const parent = await request(app)
      .post(`/api/channels/${channelId}/messages`)
      .set("Authorization", `Bearer ${token}`)
      .send({ content: "親メッセージ" });

    const res = await request(app)
      .post(`/api/channels/${channelId}/messages/${parent.body.message.id}/replies`)
      .set("Authorization", `Bearer ${token}`)
      .send({ content: "返信本文" });

    expect(res.status).toBe(201);
    expect(res.body.message).toMatchObject({
      channelId,
      userId,
      content: "返信本文",
      parentMessageId: parent.body.message.id,
    });

    const saved = await prisma.message.findUnique({ where: { id: res.body.message.id } });
    expect(saved?.parentMessageId).toBe(parent.body.message.id);
  });

  it("返信への返信は400", async () => {
    const { token } = await registerAndLogin();
    const { channelId } = await createWorkspaceWithChannel(token);
    const parent = await request(app)
      .post(`/api/channels/${channelId}/messages`)
      .set("Authorization", `Bearer ${token}`)
      .send({ content: "親メッセージ" });
    const reply = await request(app)
      .post(`/api/channels/${channelId}/messages/${parent.body.message.id}/replies`)
      .set("Authorization", `Bearer ${token}`)
      .send({ content: "返信1" });

    const res = await request(app)
      .post(`/api/channels/${channelId}/messages/${reply.body.message.id}/replies`)
      .set("Authorization", `Bearer ${token}`)
      .send({ content: "返信への返信" });

    expect(res.status).toBe(400);
  });

  it("本文が空の場合は400", async () => {
    const { token } = await registerAndLogin();
    const { channelId } = await createWorkspaceWithChannel(token);
    const parent = await request(app)
      .post(`/api/channels/${channelId}/messages`)
      .set("Authorization", `Bearer ${token}`)
      .send({ content: "親メッセージ" });

    const res = await request(app)
      .post(`/api/channels/${channelId}/messages/${parent.body.message.id}/replies`)
      .set("Authorization", `Bearer ${token}`)
      .send({ content: "" });

    expect(res.status).toBe(400);
  });

  it("添付がある場合は本文が空でも返信できる(F-015)", async () => {
    const { token } = await registerAndLogin();
    const { channelId } = await createWorkspaceWithChannel(token);
    const parent = await request(app)
      .post(`/api/channels/${channelId}/messages`)
      .set("Authorization", `Bearer ${token}`)
      .send({ content: "親メッセージ" });

    const res = await request(app)
      .post(`/api/channels/${channelId}/messages/${parent.body.message.id}/replies`)
      .set("Authorization", `Bearer ${token}`)
      .send({
        content: "",
        attachment: { url: "https://res.cloudinary.com/demo/video/upload/v1/sample.mp4", fileType: "video" },
      });

    expect(res.status).toBe(201);
    expect(res.body.message.attachments).toEqual([
      { url: "https://res.cloudinary.com/demo/video/upload/v1/sample.mp4", fileType: "video" },
    ]);
  });

  it("存在しない親メッセージの場合は404", async () => {
    const { token } = await registerAndLogin();
    const { channelId } = await createWorkspaceWithChannel(token);

    const res = await request(app)
      .post(`/api/channels/${channelId}/messages/${randomUUID()}/replies`)
      .set("Authorization", `Bearer ${token}`)
      .send({ content: "返信" });

    expect(res.status).toBe(404);
  });
});

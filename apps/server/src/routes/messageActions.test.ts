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
  return { token: res.body.token as string, userId: res.body.user.id as string };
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

  return { channelId: chRes.body.channel.id as string };
}

async function postMessage(token: string, channelId: string, content: string) {
  const res = await request(app)
    .post(`/api/channels/${channelId}/messages`)
    .set("Authorization", `Bearer ${token}`)
    .send({ content });
  return res.body.message.id as string;
}

afterAll(async () => {
  await prisma.workspace.deleteMany({ where: { id: { in: createdWorkspaceIds } } });
  await prisma.user.deleteMany({ where: { username: { in: createdUsernames } } });
  await prisma.$disconnect();
});

describe("PUT /api/messages/:id", () => {
  it("投稿者本人は編集できる", async () => {
    const { token } = await registerAndLogin();
    const { channelId } = await createWorkspaceWithChannel(token);
    const messageId = await postMessage(token, channelId, "元の本文");

    const res = await request(app)
      .put(`/api/messages/${messageId}`)
      .set("Authorization", `Bearer ${token}`)
      .send({ content: "編集後の本文" });

    expect(res.status).toBe(200);
    expect(res.body.message).toMatchObject({ content: "編集後の本文", isEdited: true });
  });

  it("投稿者本人以外は編集できず403", async () => {
    const { token: authorToken } = await registerAndLogin();
    const { channelId } = await createWorkspaceWithChannel(authorToken);
    const messageId = await postMessage(authorToken, channelId, "元の本文");

    const { token: otherToken } = await registerAndLogin();
    const res = await request(app)
      .put(`/api/messages/${messageId}`)
      .set("Authorization", `Bearer ${otherToken}`)
      .send({ content: "なりすまし編集" });

    expect(res.status).toBe(403);
  });

  it("本文が空の場合は400", async () => {
    const { token } = await registerAndLogin();
    const { channelId } = await createWorkspaceWithChannel(token);
    const messageId = await postMessage(token, channelId, "元の本文");

    const res = await request(app)
      .put(`/api/messages/${messageId}`)
      .set("Authorization", `Bearer ${token}`)
      .send({ content: "" });

    expect(res.status).toBe(400);
  });

  it("存在しないメッセージの場合は404", async () => {
    const { token } = await registerAndLogin();
    const res = await request(app)
      .put(`/api/messages/${randomUUID()}`)
      .set("Authorization", `Bearer ${token}`)
      .send({ content: "本文" });

    expect(res.status).toBe(404);
  });

  it("削除済みのメッセージは編集できず409", async () => {
    const { token } = await registerAndLogin();
    const { channelId } = await createWorkspaceWithChannel(token);
    const messageId = await postMessage(token, channelId, "削除される本文");

    await request(app)
      .delete(`/api/messages/${messageId}`)
      .set("Authorization", `Bearer ${token}`);

    const res = await request(app)
      .put(`/api/messages/${messageId}`)
      .set("Authorization", `Bearer ${token}`)
      .send({ content: "削除後の編集" });

    expect(res.status).toBe(409);
  });
});

describe("DELETE /api/messages/:id", () => {
  it("投稿者本人は削除できる", async () => {
    const { token } = await registerAndLogin();
    const { channelId } = await createWorkspaceWithChannel(token);
    const messageId = await postMessage(token, channelId, "削除される本文");

    const res = await request(app)
      .delete(`/api/messages/${messageId}`)
      .set("Authorization", `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.message.isDeleted).toBe(true);
    expect(res.body.message.content).toBe("");

    const historyRes = await request(app)
      .get(`/api/channels/${channelId}/messages`)
      .set("Authorization", `Bearer ${token}`);
    const historyMessage = historyRes.body.messages.find(
      (m: { id: string }) => m.id === messageId,
    );
    expect(historyMessage.isDeleted).toBe(true);
    expect(historyMessage.content).toBe("");
  });

  it("投稿者本人以外は削除できず403", async () => {
    const { token: authorToken } = await registerAndLogin();
    const { channelId } = await createWorkspaceWithChannel(authorToken);
    const messageId = await postMessage(authorToken, channelId, "本文");

    const { token: otherToken } = await registerAndLogin();
    const res = await request(app)
      .delete(`/api/messages/${messageId}`)
      .set("Authorization", `Bearer ${otherToken}`);

    expect(res.status).toBe(403);
  });
});

describe("POST /api/messages/:id/reactions", () => {
  it("リアクションを追加できる", async () => {
    const { token } = await registerAndLogin();
    const { channelId } = await createWorkspaceWithChannel(token);
    const messageId = await postMessage(token, channelId, "本文");

    const res = await request(app)
      .post(`/api/messages/${messageId}/reactions`)
      .set("Authorization", `Bearer ${token}`)
      .send({ emoji: "👍" });

    expect(res.status).toBe(200);
    expect(res.body.reactions).toEqual([{ emoji: "👍", userIds: [expect.any(String)] }]);
  });

  it("同じ絵文字に二重にリアクションするとトグルオフ(取り消し)される", async () => {
    const { token } = await registerAndLogin();
    const { channelId } = await createWorkspaceWithChannel(token);
    const messageId = await postMessage(token, channelId, "本文");

    await request(app)
      .post(`/api/messages/${messageId}/reactions`)
      .set("Authorization", `Bearer ${token}`)
      .send({ emoji: "👍" });

    const second = await request(app)
      .post(`/api/messages/${messageId}/reactions`)
      .set("Authorization", `Bearer ${token}`)
      .send({ emoji: "👍" });

    expect(second.status).toBe(200);
    expect(second.body.reactions).toEqual([]);
  });

  it("他のユーザーの同じ絵文字へのリアクションとは独立して集計される", async () => {
    const { token: aToken, userId: aUserId } = await registerAndLogin();
    const { channelId } = await createWorkspaceWithChannel(aToken);
    const messageId = await postMessage(aToken, channelId, "本文");

    const { token: bToken, userId: bUserId } = await registerAndLogin();
    await prisma.workspaceMember.create({
      data: {
        workspaceId: (await prisma.channel.findUniqueOrThrow({ where: { id: channelId } }))
          .workspaceId,
        userId: bUserId,
        role: "member",
      },
    });

    await request(app)
      .post(`/api/messages/${messageId}/reactions`)
      .set("Authorization", `Bearer ${aToken}`)
      .send({ emoji: "👍" });

    const res = await request(app)
      .post(`/api/messages/${messageId}/reactions`)
      .set("Authorization", `Bearer ${bToken}`)
      .send({ emoji: "👍" });

    expect(res.status).toBe(200);
    expect(res.body.reactions).toHaveLength(1);
    expect(res.body.reactions[0].userIds.sort()).toEqual([aUserId, bUserId].sort());
  });

  it("emojiが空の場合は400", async () => {
    const { token } = await registerAndLogin();
    const { channelId } = await createWorkspaceWithChannel(token);
    const messageId = await postMessage(token, channelId, "本文");

    const res = await request(app)
      .post(`/api/messages/${messageId}/reactions`)
      .set("Authorization", `Bearer ${token}`)
      .send({ emoji: "" });

    expect(res.status).toBe(400);
  });

  it("許可リストにない絵文字の場合は400", async () => {
    const { token } = await registerAndLogin();
    const { channelId } = await createWorkspaceWithChannel(token);
    const messageId = await postMessage(token, channelId, "本文");

    const res = await request(app)
      .post(`/api/messages/${messageId}/reactions`)
      .set("Authorization", `Bearer ${token}`)
      .send({ emoji: "🙃" });

    expect(res.status).toBe(400);
  });

  it("チャンネルのメンバーでない場合は403", async () => {
    const { token: authorToken } = await registerAndLogin();
    const { channelId } = await createWorkspaceWithChannel(authorToken);
    const messageId = await postMessage(authorToken, channelId, "本文");

    const { token: otherToken } = await registerAndLogin();
    const res = await request(app)
      .post(`/api/messages/${messageId}/reactions`)
      .set("Authorization", `Bearer ${otherToken}`)
      .send({ emoji: "👍" });

    expect(res.status).toBe(403);
  });

  it("削除済みのメッセージにはリアクションできず409", async () => {
    const { token } = await registerAndLogin();
    const { channelId } = await createWorkspaceWithChannel(token);
    const messageId = await postMessage(token, channelId, "削除される本文");

    await request(app)
      .delete(`/api/messages/${messageId}`)
      .set("Authorization", `Bearer ${token}`);

    const res = await request(app)
      .post(`/api/messages/${messageId}/reactions`)
      .set("Authorization", `Bearer ${token}`)
      .send({ emoji: "👍" });

    expect(res.status).toBe(409);
  });
});

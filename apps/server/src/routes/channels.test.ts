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

describe("DELETE /api/channels/:channelId", () => {
  async function setupWorkspaceWithChannel(type: "public" | "private" = "public") {
    const { token: ownerToken, userId: ownerUserId } = await registerAndLogin();
    const wsRes = await request(app)
      .post("/api/workspaces")
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({ name: "チャンネル削除テスト" });
    createdWorkspaceIds.push(wsRes.body.workspace.id);
    const workspaceId = wsRes.body.workspace.id;

    const chRes = await request(app)
      .post(`/api/workspaces/${workspaceId}/channels`)
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({ name: "general", type });

    return { ownerToken, ownerUserId, workspaceId, channelId: chRes.body.channel.id as string };
  }

  it("オーナーはチャンネルを削除でき、関連データも削除される", async () => {
    const { ownerToken, channelId } = await setupWorkspaceWithChannel();

    const res = await request(app)
      .delete(`/api/channels/${channelId}`)
      .set("Authorization", `Bearer ${ownerToken}`);

    expect(res.status).toBe(200);
    expect(res.body.channel).toEqual({ id: channelId });

    const channel = await prisma.channel.findUnique({ where: { id: channelId } });
    expect(channel).toBeNull();
  });

  it("オーナーはプライベートチャンネルも削除できる", async () => {
    const { ownerToken, channelId } = await setupWorkspaceWithChannel("private");

    const res = await request(app)
      .delete(`/api/channels/${channelId}`)
      .set("Authorization", `Bearer ${ownerToken}`);

    expect(res.status).toBe(200);
  });

  it("オーナーでないメンバーが削除しようとした場合は403", async () => {
    const { workspaceId, channelId } = await setupWorkspaceWithChannel();
    const { token: memberToken, userId: memberUserId } = await registerAndLogin();
    await prisma.workspaceMember.create({
      data: { workspaceId, userId: memberUserId, role: "member" },
    });

    const res = await request(app)
      .delete(`/api/channels/${channelId}`)
      .set("Authorization", `Bearer ${memberToken}`);

    expect(res.status).toBe(403);

    const channel = await prisma.channel.findUnique({ where: { id: channelId } });
    expect(channel).not.toBeNull();
  });

  it("ワークスペースに所属しないユーザーが削除しようとした場合は403", async () => {
    const { channelId } = await setupWorkspaceWithChannel();
    const { token: outsiderToken } = await registerAndLogin();

    const res = await request(app)
      .delete(`/api/channels/${channelId}`)
      .set("Authorization", `Bearer ${outsiderToken}`);

    expect(res.status).toBe(403);
  });

  it("存在しないチャンネルの場合は404", async () => {
    const { token } = await registerAndLogin();

    const res = await request(app)
      .delete(`/api/channels/${randomUUID()}`)
      .set("Authorization", `Bearer ${token}`);

    expect(res.status).toBe(404);
  });

  it("未認証の場合は401", async () => {
    const res = await request(app).delete(`/api/channels/${randomUUID()}`);
    expect(res.status).toBe(401);
  });
});

describe("POST /api/channels/:channelId/read", () => {
  async function setupWorkspaceWithChannel(type: "public" | "private" = "public") {
    const { token: ownerToken, userId: ownerUserId } = await registerAndLogin();
    const wsRes = await request(app)
      .post("/api/workspaces")
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({ name: "既読化テスト" });
    createdWorkspaceIds.push(wsRes.body.workspace.id);
    const workspaceId = wsRes.body.workspace.id;

    const chRes = await request(app)
      .post(`/api/workspaces/${workspaceId}/channels`)
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({ name: "general", type });

    return { ownerToken, ownerUserId, workspaceId, channelId: chRes.body.channel.id as string };
  }

  it("パブリックチャンネルでchannel_membersの行が無いメンバーでも既読化できる(行が作成される)", async () => {
    const { workspaceId, channelId } = await setupWorkspaceWithChannel();
    const { token: memberToken, userId: memberUserId } = await registerAndLogin();
    await prisma.workspaceMember.create({
      data: { workspaceId, userId: memberUserId, role: "member" },
    });

    const before = await prisma.channelMember.findUnique({
      where: { channelId_userId: { channelId, userId: memberUserId } },
    });
    expect(before).toBeNull();

    const res = await request(app)
      .post(`/api/channels/${channelId}/read`)
      .set("Authorization", `Bearer ${memberToken}`);

    expect(res.status).toBe(200);
    expect(res.body.channelId).toBe(channelId);

    const after = await prisma.channelMember.findUnique({
      where: { channelId_userId: { channelId, userId: memberUserId } },
    });
    expect(after?.lastReadAt).not.toBeNull();
  });

  it("既にchannel_membersの行があるユーザーはlast_read_atが更新される", async () => {
    const { ownerToken, ownerUserId, channelId } = await setupWorkspaceWithChannel();

    const res = await request(app)
      .post(`/api/channels/${channelId}/read`)
      .set("Authorization", `Bearer ${ownerToken}`);

    expect(res.status).toBe(200);

    const member = await prisma.channelMember.findUnique({
      where: { channelId_userId: { channelId, userId: ownerUserId } },
    });
    expect(member?.lastReadAt).not.toBeNull();
  });

  it("アクセス権のないチャンネルの場合は403", async () => {
    const { channelId } = await setupWorkspaceWithChannel("private");
    const { token: outsiderToken } = await registerAndLogin();

    const res = await request(app)
      .post(`/api/channels/${channelId}/read`)
      .set("Authorization", `Bearer ${outsiderToken}`);

    expect(res.status).toBe(403);
  });

  it("存在しないチャンネルの場合は404", async () => {
    const { token } = await registerAndLogin();

    const res = await request(app)
      .post(`/api/channels/${randomUUID()}/read`)
      .set("Authorization", `Bearer ${token}`);

    expect(res.status).toBe(404);
  });

  it("未認証の場合は401", async () => {
    const res = await request(app).post(`/api/channels/${randomUUID()}/read`);
    expect(res.status).toBe(401);
  });
});

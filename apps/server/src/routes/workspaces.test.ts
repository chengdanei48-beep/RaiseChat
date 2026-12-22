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

describe("POST /api/workspaces", () => {
  it("ワークスペースを作成し、作成者がownerとして登録される", async () => {
    const { token, userId } = await registerAndLogin();

    const res = await request(app)
      .post("/api/workspaces")
      .set("Authorization", `Bearer ${token}`)
      .send({ name: "テストワークスペース" });

    expect(res.status).toBe(201);
    expect(res.body.workspace).toMatchObject({ name: "テストワークスペース", ownerId: userId });
    createdWorkspaceIds.push(res.body.workspace.id);

    const member = await prisma.workspaceMember.findUnique({
      where: { workspaceId_userId: { workspaceId: res.body.workspace.id, userId } },
    });
    expect(member?.role).toBe("owner");
  });

  it("名前が空の場合は400", async () => {
    const { token } = await registerAndLogin();
    const res = await request(app)
      .post("/api/workspaces")
      .set("Authorization", `Bearer ${token}`)
      .send({ name: "" });
    expect(res.status).toBe(400);
  });

  it("未認証の場合は401", async () => {
    const res = await request(app).post("/api/workspaces").send({ name: "無認証" });
    expect(res.status).toBe(401);
  });
});

describe("GET /api/workspaces", () => {
  it("参加中のワークスペースのみ一覧に含まれる", async () => {
    const { token } = await registerAndLogin();
    const createRes = await request(app)
      .post("/api/workspaces")
      .set("Authorization", `Bearer ${token}`)
      .send({ name: "一覧テスト" });
    createdWorkspaceIds.push(createRes.body.workspace.id);

    const { token: otherToken } = await registerAndLogin();

    const res = await request(app).get("/api/workspaces").set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.workspaces.some((w: { id: string }) => w.id === createRes.body.workspace.id)).toBe(
      true,
    );

    const otherRes = await request(app)
      .get("/api/workspaces")
      .set("Authorization", `Bearer ${otherToken}`);
    expect(
      otherRes.body.workspaces.some((w: { id: string }) => w.id === createRes.body.workspace.id),
    ).toBe(false);
  });
});

describe("POST /api/workspaces/:workspaceId/channels", () => {
  it("パブリックチャンネルを作成できる", async () => {
    const { token, userId } = await registerAndLogin();
    const wsRes = await request(app)
      .post("/api/workspaces")
      .set("Authorization", `Bearer ${token}`)
      .send({ name: "チャンネルテスト" });
    createdWorkspaceIds.push(wsRes.body.workspace.id);

    const res = await request(app)
      .post(`/api/workspaces/${wsRes.body.workspace.id}/channels`)
      .set("Authorization", `Bearer ${token}`)
      .send({ name: "general", type: "public" });

    expect(res.status).toBe(201);
    expect(res.body.channel).toMatchObject({
      workspaceId: wsRes.body.workspace.id,
      name: "general",
      type: "public",
    });

    const member = await prisma.channelMember.findUnique({
      where: { channelId_userId: { channelId: res.body.channel.id, userId } },
    });
    expect(member).not.toBeNull();
  });

  it("ワークスペースのメンバーでない場合は403", async () => {
    const { token: ownerToken } = await registerAndLogin();
    const wsRes = await request(app)
      .post("/api/workspaces")
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({ name: "他人のワークスペース" });
    createdWorkspaceIds.push(wsRes.body.workspace.id);

    const { token: otherToken } = await registerAndLogin();
    const res = await request(app)
      .post(`/api/workspaces/${wsRes.body.workspace.id}/channels`)
      .set("Authorization", `Bearer ${otherToken}`)
      .send({ name: "general", type: "public" });

    expect(res.status).toBe(403);
  });

  it("typeがpublic/private以外の場合は400", async () => {
    const { token } = await registerAndLogin();
    const wsRes = await request(app)
      .post("/api/workspaces")
      .set("Authorization", `Bearer ${token}`)
      .send({ name: "type検証" });
    createdWorkspaceIds.push(wsRes.body.workspace.id);

    const res = await request(app)
      .post(`/api/workspaces/${wsRes.body.workspace.id}/channels`)
      .set("Authorization", `Bearer ${token}`)
      .send({ name: "secret", type: "unknown" });

    expect(res.status).toBe(400);
  });

  it("プライベートチャンネルを作成でき、指定したメンバーのみchannel_membersに登録される", async () => {
    const { token: ownerToken, userId: ownerUserId } = await registerAndLogin();
    const wsRes = await request(app)
      .post("/api/workspaces")
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({ name: "プライベートチャンネルテスト" });
    createdWorkspaceIds.push(wsRes.body.workspace.id);
    const workspaceId = wsRes.body.workspace.id;

    const { userId: invitedUserId, username: invitedUsername } = await registerAndLogin();
    await prisma.workspaceMember.create({
      data: { workspaceId, userId: invitedUserId, role: "member" },
    });
    const { userId: notInvitedUserId } = await registerAndLogin();
    await prisma.workspaceMember.create({
      data: { workspaceId, userId: notInvitedUserId, role: "member" },
    });

    const res = await request(app)
      .post(`/api/workspaces/${workspaceId}/channels`)
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({ name: "secret", type: "private", memberUsernames: [invitedUsername] });

    expect(res.status).toBe(201);
    expect(res.body.channel.type).toBe("private");

    const channelId = res.body.channel.id;
    const ownerMember = await prisma.channelMember.findUnique({
      where: { channelId_userId: { channelId, userId: ownerUserId } },
    });
    expect(ownerMember).not.toBeNull();
    const invitedMember = await prisma.channelMember.findUnique({
      where: { channelId_userId: { channelId, userId: invitedUserId } },
    });
    expect(invitedMember).not.toBeNull();
    const notInvitedMember = await prisma.channelMember.findUnique({
      where: { channelId_userId: { channelId, userId: notInvitedUserId } },
    });
    expect(notInvitedMember).toBeNull();
  });

  it("memberUsernamesに存在しないユーザー名が含まれる場合は400", async () => {
    const { token } = await registerAndLogin();
    const wsRes = await request(app)
      .post("/api/workspaces")
      .set("Authorization", `Bearer ${token}`)
      .send({ name: "プライベート存在しないユーザーテスト" });
    createdWorkspaceIds.push(wsRes.body.workspace.id);

    const res = await request(app)
      .post(`/api/workspaces/${wsRes.body.workspace.id}/channels`)
      .set("Authorization", `Bearer ${token}`)
      .send({ name: "secret", type: "private", memberUsernames: ["no_such_user_xyz"] });

    expect(res.status).toBe(400);
  });

  it("memberUsernamesにワークスペースのメンバーでないユーザー名が含まれる場合は400", async () => {
    const { token } = await registerAndLogin();
    const wsRes = await request(app)
      .post("/api/workspaces")
      .set("Authorization", `Bearer ${token}`)
      .send({ name: "プライベート非メンバーテスト" });
    createdWorkspaceIds.push(wsRes.body.workspace.id);

    const { username: outsiderUsername } = await registerAndLogin();

    const res = await request(app)
      .post(`/api/workspaces/${wsRes.body.workspace.id}/channels`)
      .set("Authorization", `Bearer ${token}`)
      .send({ name: "secret", type: "private", memberUsernames: [outsiderUsername] });

    expect(res.status).toBe(400);
  });

  it("存在しないワークスペースの場合は404", async () => {
    const { token } = await registerAndLogin();
    const res = await request(app)
      .post(`/api/workspaces/${randomUUID()}/channels`)
      .set("Authorization", `Bearer ${token}`)
      .send({ name: "general", type: "public" });

    expect(res.status).toBe(404);
  });
});

describe("GET /api/workspaces/:workspaceId/channels", () => {
  it("パブリックチャンネルはワークスペースの全メンバーに見える", async () => {
    const { token: ownerToken } = await registerAndLogin();
    const wsRes = await request(app)
      .post("/api/workspaces")
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({ name: "公開範囲テスト" });
    createdWorkspaceIds.push(wsRes.body.workspace.id);
    const workspaceId = wsRes.body.workspace.id;

    await request(app)
      .post(`/api/workspaces/${workspaceId}/channels`)
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({ name: "general", type: "public" });

    const { token: memberToken, userId: memberUserId } = await registerAndLogin();
    await prisma.workspaceMember.create({
      data: { workspaceId, userId: memberUserId, role: "member" },
    });

    const res = await request(app)
      .get(`/api/workspaces/${workspaceId}/channels`)
      .set("Authorization", `Bearer ${memberToken}`);

    expect(res.status).toBe(200);
    expect(res.body.channels.some((c: { name: string }) => c.name === "general")).toBe(true);
  });
});

describe("GET /api/workspaces/:workspaceId/members", () => {
  it("ワークスペースのメンバー一覧を取得できる", async () => {
    const { token: ownerToken, userId: ownerUserId } = await registerAndLogin();
    const wsRes = await request(app)
      .post("/api/workspaces")
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({ name: "メンバー一覧テスト" });
    createdWorkspaceIds.push(wsRes.body.workspace.id);
    const workspaceId = wsRes.body.workspace.id;

    const { userId: memberUserId } = await registerAndLogin();
    await prisma.workspaceMember.create({
      data: { workspaceId, userId: memberUserId, role: "member" },
    });

    const res = await request(app)
      .get(`/api/workspaces/${workspaceId}/members`)
      .set("Authorization", `Bearer ${ownerToken}`);

    expect(res.status).toBe(200);
    const ids = res.body.members.map((m: { id: string }) => m.id);
    expect(ids).toEqual(expect.arrayContaining([ownerUserId, memberUserId]));
  });

  it("ワークスペースのメンバーでない場合は403", async () => {
    const { token: ownerToken } = await registerAndLogin();
    const wsRes = await request(app)
      .post("/api/workspaces")
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({ name: "メンバー一覧403テスト" });
    createdWorkspaceIds.push(wsRes.body.workspace.id);

    const { token: otherToken } = await registerAndLogin();
    const res = await request(app)
      .get(`/api/workspaces/${wsRes.body.workspace.id}/members`)
      .set("Authorization", `Bearer ${otherToken}`);

    expect(res.status).toBe(403);
  });
});

describe("DELETE /api/workspaces/:workspaceId/members/:userId", () => {
  async function setupWorkspaceWithMember() {
    const { token: ownerToken, userId: ownerUserId } = await registerAndLogin();
    const wsRes = await request(app)
      .post("/api/workspaces")
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({ name: "キックテスト" });
    createdWorkspaceIds.push(wsRes.body.workspace.id);
    const workspaceId = wsRes.body.workspace.id;

    const { token: memberToken, userId: memberUserId } = await registerAndLogin();
    await prisma.workspaceMember.create({
      data: { workspaceId, userId: memberUserId, role: "member" },
    });

    return { ownerToken, ownerUserId, memberToken, memberUserId, workspaceId };
  }

  it("オーナーはメンバーをキックでき、所属チャンネルのchannel_membersからも削除される", async () => {
    const { ownerToken, memberUserId, workspaceId } = await setupWorkspaceWithMember();

    const chRes = await request(app)
      .post(`/api/workspaces/${workspaceId}/channels`)
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({ name: "general", type: "public" });
    await prisma.channelMember.create({
      data: { channelId: chRes.body.channel.id, userId: memberUserId },
    });

    const res = await request(app)
      .delete(`/api/workspaces/${workspaceId}/members/${memberUserId}`)
      .set("Authorization", `Bearer ${ownerToken}`);

    expect(res.status).toBe(200);

    const membership = await prisma.workspaceMember.findUnique({
      where: { workspaceId_userId: { workspaceId, userId: memberUserId } },
    });
    expect(membership).toBeNull();

    const channelMembership = await prisma.channelMember.findUnique({
      where: { channelId_userId: { channelId: chRes.body.channel.id, userId: memberUserId } },
    });
    expect(channelMembership).toBeNull();
  });

  it("メンバーがキックしようとした場合は403", async () => {
    const { memberToken, workspaceId } = await setupWorkspaceWithMember();
    const { userId: anotherUserId } = await registerAndLogin();
    await prisma.workspaceMember.create({
      data: { workspaceId, userId: anotherUserId, role: "member" },
    });

    const res = await request(app)
      .delete(`/api/workspaces/${workspaceId}/members/${anotherUserId}`)
      .set("Authorization", `Bearer ${memberToken}`);

    expect(res.status).toBe(403);
  });

  it("オーナー自身をキックしようとした場合は403", async () => {
    const { ownerToken, ownerUserId, workspaceId } = await setupWorkspaceWithMember();

    const res = await request(app)
      .delete(`/api/workspaces/${workspaceId}/members/${ownerUserId}`)
      .set("Authorization", `Bearer ${ownerToken}`);

    expect(res.status).toBe(403);
  });

  it("対象がメンバーでない場合は404", async () => {
    const { ownerToken, workspaceId } = await setupWorkspaceWithMember();

    const res = await request(app)
      .delete(`/api/workspaces/${workspaceId}/members/${randomUUID()}`)
      .set("Authorization", `Bearer ${ownerToken}`);

    expect(res.status).toBe(404);
  });
});

describe("GET /api/workspaces/:workspaceId/unread", () => {
  it("未読メッセージ件数を返す(自分の投稿は未読に数えない)", async () => {
    const { token: ownerToken } = await registerAndLogin();
    const wsRes = await request(app)
      .post("/api/workspaces")
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({ name: "未読集計テスト" });
    createdWorkspaceIds.push(wsRes.body.workspace.id);
    const workspaceId = wsRes.body.workspace.id;

    const chRes = await request(app)
      .post(`/api/workspaces/${workspaceId}/channels`)
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({ name: "general", type: "public" });
    const channelId = chRes.body.channel.id as string;

    const { token: memberToken, userId: memberUserId } = await registerAndLogin();
    await prisma.workspaceMember.create({
      data: { workspaceId, userId: memberUserId, role: "member" },
    });

    await request(app)
      .post(`/api/channels/${channelId}/messages`)
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({ content: "他人からのメッセージ" });

    await request(app)
      .post(`/api/channels/${channelId}/messages`)
      .set("Authorization", `Bearer ${memberToken}`)
      .send({ content: "自分のメッセージ" });

    const res = await request(app)
      .get(`/api/workspaces/${workspaceId}/unread`)
      .set("Authorization", `Bearer ${memberToken}`);

    expect(res.status).toBe(200);
    const badge = res.body.badges.find((b: { channelId: string }) => b.channelId === channelId);
    expect(badge).toMatchObject({ channelId, unreadCount: 1, mentionCount: 0 });
  });

  it("既読化後は未読件数が0になる", async () => {
    const { token: ownerToken } = await registerAndLogin();
    const wsRes = await request(app)
      .post("/api/workspaces")
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({ name: "既読後未読集計テスト" });
    createdWorkspaceIds.push(wsRes.body.workspace.id);
    const workspaceId = wsRes.body.workspace.id;

    const chRes = await request(app)
      .post(`/api/workspaces/${workspaceId}/channels`)
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({ name: "general", type: "public" });
    const channelId = chRes.body.channel.id as string;

    const { token: memberToken, userId: memberUserId } = await registerAndLogin();
    await prisma.workspaceMember.create({
      data: { workspaceId, userId: memberUserId, role: "member" },
    });

    await request(app)
      .post(`/api/channels/${channelId}/messages`)
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({ content: "既読化前のメッセージ" });

    await request(app)
      .post(`/api/channels/${channelId}/read`)
      .set("Authorization", `Bearer ${memberToken}`);

    const res = await request(app)
      .get(`/api/workspaces/${workspaceId}/unread`)
      .set("Authorization", `Bearer ${memberToken}`);

    expect(res.status).toBe(200);
    const badge = res.body.badges.find((b: { channelId: string }) => b.channelId === channelId);
    expect(badge).toMatchObject({ channelId, unreadCount: 0, mentionCount: 0 });
  });

  it("メンション件数を返す", async () => {
    const { token: ownerToken } = await registerAndLogin();
    const wsRes = await request(app)
      .post("/api/workspaces")
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({ name: "メンション集計テスト" });
    createdWorkspaceIds.push(wsRes.body.workspace.id);
    const workspaceId = wsRes.body.workspace.id;

    const chRes = await request(app)
      .post(`/api/workspaces/${workspaceId}/channels`)
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({ name: "general", type: "public" });
    const channelId = chRes.body.channel.id as string;

    const { token: memberToken, userId: memberUserId, username: memberUsername } =
      await registerAndLogin();
    await prisma.workspaceMember.create({
      data: { workspaceId, userId: memberUserId, role: "member" },
    });

    await request(app)
      .post(`/api/channels/${channelId}/messages`)
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({ content: `@${memberUsername} こんにちは` });

    const res = await request(app)
      .get(`/api/workspaces/${workspaceId}/unread`)
      .set("Authorization", `Bearer ${memberToken}`);

    expect(res.status).toBe(200);
    const badge = res.body.badges.find((b: { channelId: string }) => b.channelId === channelId);
    expect(badge).toMatchObject({ channelId, mentionCount: 1 });
  });

  it("ワークスペースのメンバーでない場合は403", async () => {
    const { token: ownerToken } = await registerAndLogin();
    const wsRes = await request(app)
      .post("/api/workspaces")
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({ name: "未読集計権限テスト" });
    createdWorkspaceIds.push(wsRes.body.workspace.id);

    const { token: outsiderToken } = await registerAndLogin();

    const res = await request(app)
      .get(`/api/workspaces/${wsRes.body.workspace.id}/unread`)
      .set("Authorization", `Bearer ${outsiderToken}`);

    expect(res.status).toBe(403);
  });

  it("未認証の場合は401", async () => {
    const res = await request(app).get(`/api/workspaces/${randomUUID()}/unread`);
    expect(res.status).toBe(401);
  });
});

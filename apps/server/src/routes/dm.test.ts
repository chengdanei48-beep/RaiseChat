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

async function createWorkspace(token: string) {
  const res = await request(app)
    .post("/api/workspaces")
    .set("Authorization", `Bearer ${token}`)
    .send({ name: `ws_${randomUUID().slice(0, 8)}` });
  createdWorkspaceIds.push(res.body.workspace.id);
  return res.body.workspace.id as string;
}

afterAll(async () => {
  await prisma.workspace.deleteMany({ where: { id: { in: createdWorkspaceIds } } });
  await prisma.user.deleteMany({ where: { username: { in: createdUsernames } } });
  await prisma.$disconnect();
});

describe("POST /api/dm", () => {
  it("DMを新規作成できる", async () => {
    const { token: aToken } = await registerAndLogin();
    const { userId: bUserId } = await registerAndLogin();
    const workspaceId = await createWorkspace(aToken);
    await prisma.workspaceMember.create({ data: { workspaceId, userId: bUserId, role: "member" } });

    const res = await request(app)
      .post("/api/dm")
      .set("Authorization", `Bearer ${aToken}`)
      .send({ workspaceId, userId: bUserId });

    expect(res.status).toBe(201);
    expect(res.body.channel).toMatchObject({ workspaceId, type: "dm" });
    expect(res.body.channel.partner.id).toBe(bUserId);

    const members = await prisma.channelMember.findMany({
      where: { channelId: res.body.channel.id },
    });
    expect(members).toHaveLength(2);
  });

  it("既存のDMがあれば新規作成せず再利用する", async () => {
    const { token: aToken } = await registerAndLogin();
    const { userId: bUserId } = await registerAndLogin();
    const workspaceId = await createWorkspace(aToken);
    await prisma.workspaceMember.create({ data: { workspaceId, userId: bUserId, role: "member" } });

    const first = await request(app)
      .post("/api/dm")
      .set("Authorization", `Bearer ${aToken}`)
      .send({ workspaceId, userId: bUserId });
    const second = await request(app)
      .post("/api/dm")
      .set("Authorization", `Bearer ${aToken}`)
      .send({ workspaceId, userId: bUserId });

    expect(first.status).toBe(201);
    expect(second.status).toBe(200);
    expect(second.body.channel.id).toBe(first.body.channel.id);

    const channelCount = await prisma.channel.count({ where: { workspaceId, type: "dm" } });
    expect(channelCount).toBe(1);
  });

  it("同時に2回リクエストしてもDMが重複作成されない", async () => {
    const { token: aToken } = await registerAndLogin();
    const { userId: bUserId } = await registerAndLogin();
    const workspaceId = await createWorkspace(aToken);
    await prisma.workspaceMember.create({ data: { workspaceId, userId: bUserId, role: "member" } });

    const [first, second] = await Promise.all([
      request(app)
        .post("/api/dm")
        .set("Authorization", `Bearer ${aToken}`)
        .send({ workspaceId, userId: bUserId }),
      request(app)
        .post("/api/dm")
        .set("Authorization", `Bearer ${aToken}`)
        .send({ workspaceId, userId: bUserId }),
    ]);

    expect([first.status, second.status].sort()).toEqual([200, 201]);
    expect(first.body.channel.id).toBe(second.body.channel.id);

    const channelCount = await prisma.channel.count({ where: { workspaceId, type: "dm" } });
    expect(channelCount).toBe(1);
  });

  it("キック後に再招待されchannel_membersが失われていても、既存DMを開くと復元される", async () => {
    const { token: aToken, userId: aUserId } = await registerAndLogin();
    const { userId: bUserId } = await registerAndLogin();
    const workspaceId = await createWorkspace(aToken);
    await prisma.workspaceMember.create({ data: { workspaceId, userId: bUserId, role: "member" } });

    const created = await request(app)
      .post("/api/dm")
      .set("Authorization", `Bearer ${aToken}`)
      .send({ workspaceId, userId: bUserId });
    const channelId = created.body.channel.id as string;

    // キック相当の操作を模してchannel_membersを削除する(実際のキックAPIと同じ状態を再現)
    await prisma.channelMember.deleteMany({ where: { channelId, userId: bUserId } });

    const reopened = await request(app)
      .post("/api/dm")
      .set("Authorization", `Bearer ${aToken}`)
      .send({ workspaceId, userId: bUserId });

    expect(reopened.status).toBe(200);
    expect(reopened.body.channel.id).toBe(channelId);

    const restored = await prisma.channelMember.findUnique({
      where: { channelId_userId: { channelId, userId: bUserId } },
    });
    expect(restored).not.toBeNull();

    const selfMember = await prisma.channelMember.findUnique({
      where: { channelId_userId: { channelId, userId: aUserId } },
    });
    expect(selfMember).not.toBeNull();
  });

  it("自分自身を指定した場合は400", async () => {
    const { token, userId } = await registerAndLogin();
    const workspaceId = await createWorkspace(token);

    const res = await request(app)
      .post("/api/dm")
      .set("Authorization", `Bearer ${token}`)
      .send({ workspaceId, userId });

    expect(res.status).toBe(400);
  });

  it("自分がワークスペースのメンバーでない場合は403", async () => {
    const { token: ownerToken } = await registerAndLogin();
    const workspaceId = await createWorkspace(ownerToken);
    const { token: outsiderToken } = await registerAndLogin();
    const { userId: thirdUserId } = await registerAndLogin();
    await prisma.workspaceMember.create({
      data: { workspaceId, userId: thirdUserId, role: "member" },
    });

    const res = await request(app)
      .post("/api/dm")
      .set("Authorization", `Bearer ${outsiderToken}`)
      .send({ workspaceId, userId: thirdUserId });

    expect(res.status).toBe(403);
  });

  it("相手が存在しない場合は404", async () => {
    const { token } = await registerAndLogin();
    const workspaceId = await createWorkspace(token);

    const res = await request(app)
      .post("/api/dm")
      .set("Authorization", `Bearer ${token}`)
      .send({ workspaceId, userId: randomUUID() });

    expect(res.status).toBe(404);
  });
});

describe("GET /api/dm", () => {
  it("参加しているDMの一覧を取得できる", async () => {
    const { token: aToken } = await registerAndLogin();
    const { token: bToken, userId: bUserId } = await registerAndLogin();
    const workspaceId = await createWorkspace(aToken);
    await prisma.workspaceMember.create({ data: { workspaceId, userId: bUserId, role: "member" } });

    const created = await request(app)
      .post("/api/dm")
      .set("Authorization", `Bearer ${aToken}`)
      .send({ workspaceId, userId: bUserId });

    const res = await request(app)
      .get(`/api/dm?workspaceId=${workspaceId}`)
      .set("Authorization", `Bearer ${bToken}`);

    expect(res.status).toBe(200);
    expect(res.body.channels.some((c: { id: string }) => c.id === created.body.channel.id)).toBe(
      true,
    );
  });
});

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

describe("POST /api/invitations", () => {
  it("ワークスペースメンバーは他のユーザーを招待できる", async () => {
    const { token: ownerToken } = await registerAndLogin();
    const workspaceId = await createWorkspace(ownerToken);
    const { username: inviteeUsername } = await registerAndLogin();

    const res = await request(app)
      .post("/api/invitations")
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({ workspaceId, invitedUsername: inviteeUsername });

    expect(res.status).toBe(201);
    expect(res.body.invitation).toMatchObject({
      workspaceId,
      invitedUsername: inviteeUsername,
      status: "pending",
    });
  });

  it("ワークスペースメンバーでない場合は403", async () => {
    const { token: ownerToken } = await registerAndLogin();
    const workspaceId = await createWorkspace(ownerToken);
    const { token: otherToken } = await registerAndLogin();
    const { username: inviteeUsername } = await registerAndLogin();

    const res = await request(app)
      .post("/api/invitations")
      .set("Authorization", `Bearer ${otherToken}`)
      .send({ workspaceId, invitedUsername: inviteeUsername });

    expect(res.status).toBe(403);
  });

  it("招待先のユーザーが存在しない場合は404", async () => {
    const { token: ownerToken } = await registerAndLogin();
    const workspaceId = await createWorkspace(ownerToken);

    const res = await request(app)
      .post("/api/invitations")
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({ workspaceId, invitedUsername: "no_such_user_abcdef" });

    expect(res.status).toBe(404);
  });

  it("既にメンバーのユーザーを招待すると409", async () => {
    const { token: ownerToken, username: ownerUsername } = await registerAndLogin();
    const workspaceId = await createWorkspace(ownerToken);

    const res = await request(app)
      .post("/api/invitations")
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({ workspaceId, invitedUsername: ownerUsername });

    expect(res.status).toBe(409);
  });

  it("同じユーザーに重複して招待すると409", async () => {
    const { token: ownerToken } = await registerAndLogin();
    const workspaceId = await createWorkspace(ownerToken);
    const { username: inviteeUsername } = await registerAndLogin();

    await request(app)
      .post("/api/invitations")
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({ workspaceId, invitedUsername: inviteeUsername });
    const res = await request(app)
      .post("/api/invitations")
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({ workspaceId, invitedUsername: inviteeUsername });

    expect(res.status).toBe(409);
  });

  it("同時に2回招待しても招待は1件しか作成されない", async () => {
    const { token: ownerToken } = await registerAndLogin();
    const workspaceId = await createWorkspace(ownerToken);
    const { username: inviteeUsername } = await registerAndLogin();

    const [first, second] = await Promise.all([
      request(app)
        .post("/api/invitations")
        .set("Authorization", `Bearer ${ownerToken}`)
        .send({ workspaceId, invitedUsername: inviteeUsername }),
      request(app)
        .post("/api/invitations")
        .set("Authorization", `Bearer ${ownerToken}`)
        .send({ workspaceId, invitedUsername: inviteeUsername }),
    ]);

    expect([first.status, second.status].sort()).toEqual([201, 409]);
    const invitationCount = await prisma.invitation.count({
      where: { workspaceId, invitedUsername: inviteeUsername },
    });
    expect(invitationCount).toBe(1);
  });
});

describe("GET /api/invitations", () => {
  it("自分宛てのpending招待一覧を取得できる", async () => {
    const { token: ownerToken } = await registerAndLogin();
    const workspaceId = await createWorkspace(ownerToken);
    const { token: inviteeToken, username: inviteeUsername } = await registerAndLogin();

    await request(app)
      .post("/api/invitations")
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({ workspaceId, invitedUsername: inviteeUsername });

    const res = await request(app)
      .get("/api/invitations")
      .set("Authorization", `Bearer ${inviteeToken}`);

    expect(res.status).toBe(200);
    expect(res.body.invitations).toHaveLength(1);
    expect(res.body.invitations[0]).toMatchObject({ workspaceId, status: "pending" });
  });

  it("自分宛てでない招待は含まれない", async () => {
    const { token: ownerToken } = await registerAndLogin();
    const workspaceId = await createWorkspace(ownerToken);
    const { username: inviteeUsername } = await registerAndLogin();
    const { token: unrelatedToken } = await registerAndLogin();

    await request(app)
      .post("/api/invitations")
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({ workspaceId, invitedUsername: inviteeUsername });

    const res = await request(app)
      .get("/api/invitations")
      .set("Authorization", `Bearer ${unrelatedToken}`);

    expect(res.body.invitations).toEqual([]);
  });
});

describe("POST /api/invitations/:id/accept", () => {
  it("招待を承諾するとワークスペースメンバーになる", async () => {
    const { token: ownerToken } = await registerAndLogin();
    const workspaceId = await createWorkspace(ownerToken);
    const { token: inviteeToken, userId: inviteeId, username: inviteeUsername } =
      await registerAndLogin();

    const inviteRes = await request(app)
      .post("/api/invitations")
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({ workspaceId, invitedUsername: inviteeUsername });

    const res = await request(app)
      .post(`/api/invitations/${inviteRes.body.invitation.id}/accept`)
      .set("Authorization", `Bearer ${inviteeToken}`);

    expect(res.status).toBe(200);
    expect(res.body.workspace).toMatchObject({ id: workspaceId, role: "member" });

    const membership = await prisma.workspaceMember.findUnique({
      where: { workspaceId_userId: { workspaceId, userId: inviteeId } },
    });
    expect(membership).not.toBeNull();

    const invitation = await prisma.invitation.findUnique({
      where: { id: inviteRes.body.invitation.id },
    });
    expect(invitation?.status).toBe("accepted");
  });

  it("自分宛てでない招待を承諾しようとすると403", async () => {
    const { token: ownerToken } = await registerAndLogin();
    const workspaceId = await createWorkspace(ownerToken);
    const { username: inviteeUsername } = await registerAndLogin();
    const { token: unrelatedToken } = await registerAndLogin();

    const inviteRes = await request(app)
      .post("/api/invitations")
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({ workspaceId, invitedUsername: inviteeUsername });

    const res = await request(app)
      .post(`/api/invitations/${inviteRes.body.invitation.id}/accept`)
      .set("Authorization", `Bearer ${unrelatedToken}`);

    expect(res.status).toBe(403);
  });

  it("存在しない招待の場合は404", async () => {
    const { token } = await registerAndLogin();

    const res = await request(app)
      .post(`/api/invitations/${randomUUID()}/accept`)
      .set("Authorization", `Bearer ${token}`);

    expect(res.status).toBe(404);
  });

  it("既に承諾済みの招待を再度承諾しようとすると409", async () => {
    const { token: ownerToken } = await registerAndLogin();
    const workspaceId = await createWorkspace(ownerToken);
    const { token: inviteeToken, username: inviteeUsername } = await registerAndLogin();

    const inviteRes = await request(app)
      .post("/api/invitations")
      .set("Authorization", `Bearer ${ownerToken}`)
      .send({ workspaceId, invitedUsername: inviteeUsername });

    await request(app)
      .post(`/api/invitations/${inviteRes.body.invitation.id}/accept`)
      .set("Authorization", `Bearer ${inviteeToken}`);
    const res = await request(app)
      .post(`/api/invitations/${inviteRes.body.invitation.id}/accept`)
      .set("Authorization", `Bearer ${inviteeToken}`);

    expect(res.status).toBe(409);
  });
});

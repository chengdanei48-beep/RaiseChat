import { Prisma } from "@prisma/client";
import { Router } from "express";
import { prisma } from "../lib/prisma.js";
import { isValidUsername } from "../lib/validation.js";
import { authenticate } from "../middleware/auth.js";

export const invitationsRouter = Router();

invitationsRouter.use(authenticate);

function isUniqueConstraintViolation(err: unknown): boolean {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002";
}

invitationsRouter.post("/", async (req, res) => {
  const { workspaceId, invitedUsername } = req.body ?? {};

  if (typeof workspaceId !== "string" || !isValidUsername(invitedUsername)) {
    res
      .status(400)
      .json({ error: { code: "INVALID_INPUT", message: "workspaceId/invitedUsernameが不正です" } });
    return;
  }

  const workspace = await prisma.workspace.findUnique({ where: { id: workspaceId } });
  if (!workspace) {
    res.status(404).json({ error: { code: "NOT_FOUND", message: "ワークスペースが見つかりません" } });
    return;
  }

  const selfMembership = await prisma.workspaceMember.findUnique({
    where: { workspaceId_userId: { workspaceId, userId: req.user!.id } },
  });
  if (!selfMembership) {
    res
      .status(403)
      .json({ error: { code: "FORBIDDEN", message: "このワークスペースのメンバーではありません" } });
    return;
  }

  const invitedUser = await prisma.user.findUnique({ where: { username: invitedUsername } });
  if (!invitedUser) {
    res.status(404).json({ error: { code: "NOT_FOUND", message: "招待先のユーザーが見つかりません" } });
    return;
  }

  const existingMembership = await prisma.workspaceMember.findUnique({
    where: { workspaceId_userId: { workspaceId, userId: invitedUser.id } },
  });
  if (existingMembership) {
    res
      .status(409)
      .json({ error: { code: "ALREADY_MEMBER", message: "既にワークスペースのメンバーです" } });
    return;
  }

  const existingInvitation = await prisma.invitation.findFirst({
    where: { workspaceId, invitedUsername, status: "pending" },
  });
  if (existingInvitation) {
    res
      .status(409)
      .json({ error: { code: "ALREADY_INVITED", message: "既に招待済みです" } });
    return;
  }

  let invitation;
  try {
    invitation = await prisma.invitation.create({
      data: { workspaceId, invitedBy: req.user!.id, invitedUsername },
    });
  } catch (err) {
    // 同時に同じ相手へ招待された場合、unique(workspace_id, invited_username)制約で防ぐ
    if (!isUniqueConstraintViolation(err)) throw err;
    res.status(409).json({ error: { code: "ALREADY_INVITED", message: "既に招待済みです" } });
    return;
  }

  res.status(201).json({
    invitation: {
      id: invitation.id,
      workspaceId: invitation.workspaceId,
      invitedBy: invitation.invitedBy,
      invitedUsername: invitation.invitedUsername,
      status: invitation.status,
      createdAt: invitation.createdAt.toISOString(),
    },
  });
});

invitationsRouter.get("/", async (req, res) => {
  const invitations = await prisma.invitation.findMany({
    where: { invitedUsername: req.user!.username, status: "pending" },
    include: { workspace: true, inviter: true },
  });

  res.status(200).json({
    invitations: invitations.map((invitation) => ({
      id: invitation.id,
      workspaceId: invitation.workspaceId,
      workspaceName: invitation.workspace.name,
      invitedBy: invitation.invitedBy,
      invitedByUsername: invitation.inviter.username,
      status: invitation.status,
      createdAt: invitation.createdAt.toISOString(),
    })),
  });
});

invitationsRouter.post("/:id/accept", async (req, res) => {
  const invitationId = String(req.params.id);

  const invitation = await prisma.invitation.findUnique({
    where: { id: invitationId },
    include: { workspace: true },
  });
  if (!invitation) {
    res.status(404).json({ error: { code: "NOT_FOUND", message: "招待が見つかりません" } });
    return;
  }

  if (invitation.invitedUsername !== req.user!.username) {
    res
      .status(403)
      .json({ error: { code: "FORBIDDEN", message: "自分宛ての招待ではありません" } });
    return;
  }

  if (invitation.status !== "pending") {
    res.status(409).json({ error: { code: "ALREADY_ACCEPTED", message: "既に承諾済みです" } });
    return;
  }

  try {
    await prisma.workspaceMember.create({
      data: { workspaceId: invitation.workspaceId, userId: req.user!.id, role: "member" },
    });
  } catch (err) {
    if (!isUniqueConstraintViolation(err)) throw err;
    // 既にメンバーの場合はそのまま承諾扱いにする(同時承諾のレース対策)
  }

  await prisma.invitation.update({ where: { id: invitation.id }, data: { status: "accepted" } });

  res.status(200).json({
    workspace: {
      id: invitation.workspace.id,
      name: invitation.workspace.name,
      ownerId: invitation.workspace.ownerId,
      role: "member",
    },
  });
});

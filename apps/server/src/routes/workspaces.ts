import { Router } from "express";
import { prisma } from "../lib/prisma.js";
import { isValidChannelName, isValidWorkspaceName } from "../lib/validation.js";
import { authenticate } from "../middleware/auth.js";
import { requireWorkspaceMember } from "../middleware/workspace.js";

export const workspacesRouter = Router();

workspacesRouter.use(authenticate);

workspacesRouter.post("/", async (req, res) => {
  const { name } = req.body ?? {};

  if (!isValidWorkspaceName(name)) {
    res.status(400).json({
      error: { code: "INVALID_INPUT", message: "ワークスペース名の形式が不正です" },
    });
    return;
  }

  const workspace = await prisma.workspace.create({
    data: {
      name,
      ownerId: req.user!.id,
      members: {
        create: { userId: req.user!.id, role: "owner" },
      },
    },
  });

  res.status(201).json({
    workspace: { id: workspace.id, name: workspace.name, ownerId: workspace.ownerId },
  });
});

workspacesRouter.get("/", async (req, res) => {
  const memberships = await prisma.workspaceMember.findMany({
    where: { userId: req.user!.id },
    include: { workspace: true },
  });

  res.status(200).json({
    workspaces: memberships.map((m) => ({
      id: m.workspace.id,
      name: m.workspace.name,
      ownerId: m.workspace.ownerId,
      role: m.role,
    })),
  });
});

workspacesRouter.post("/:workspaceId/channels", requireWorkspaceMember, async (req, res) => {
  const { name, type } = req.body ?? {};
  const workspaceId = String(req.params.workspaceId);

  if (!isValidChannelName(name) || type !== "public") {
    res.status(400).json({
      error: { code: "INVALID_INPUT", message: "チャンネル名またはtypeが不正です" },
    });
    return;
  }

  const channel = await prisma.channel.create({
    data: {
      workspaceId,
      name,
      type,
      createdBy: req.user!.id,
      members: {
        create: { userId: req.user!.id },
      },
    },
  });

  res.status(201).json({
    channel: {
      id: channel.id,
      workspaceId: channel.workspaceId,
      name: channel.name,
      type: channel.type,
    },
  });
});

workspacesRouter.get("/:workspaceId/members", requireWorkspaceMember, async (req, res) => {
  const workspaceId = String(req.params.workspaceId);

  const members = await prisma.workspaceMember.findMany({
    where: { workspaceId },
    include: { user: true },
  });

  res.status(200).json({
    members: members.map((m) => ({
      id: m.user.id,
      username: m.user.username,
      displayName: m.user.displayName,
      status: m.user.status,
      avatarUrl: m.user.avatarUrl,
      role: m.role,
    })),
  });
});

workspacesRouter.get("/:workspaceId/channels", requireWorkspaceMember, async (req, res) => {
  const workspaceId = String(req.params.workspaceId);

  const channels = await prisma.channel.findMany({
    where: {
      workspaceId,
      type: { not: "dm" },
      OR: [{ type: "public" }, { members: { some: { userId: req.user!.id } } }],
    },
  });

  res.status(200).json({
    channels: channels.map((c) => ({
      id: c.id,
      workspaceId: c.workspaceId,
      name: c.name,
      type: c.type,
    })),
  });
});

import { Router } from "express";
import { prisma } from "../lib/prisma.js";
import { listAccessibleChannels } from "../lib/channelAccess.js";
import { computeChannelBadge } from "../lib/notifications.js";
import { isValidChannelName, isValidChannelType, isValidWorkspaceName } from "../lib/validation.js";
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
  const { name, type, memberUsernames } = req.body ?? {};
  const workspaceId = String(req.params.workspaceId);

  if (!isValidChannelName(name) || !isValidChannelType(type)) {
    res.status(400).json({
      error: { code: "INVALID_INPUT", message: "チャンネル名またはtypeが不正です" },
    });
    return;
  }

  let memberIds: string[] = [];
  if (type === "private") {
    if (memberUsernames !== undefined) {
      if (
        !Array.isArray(memberUsernames) ||
        !memberUsernames.every((u): u is string => typeof u === "string")
      ) {
        res
          .status(400)
          .json({ error: { code: "INVALID_INPUT", message: "memberUsernamesの形式が不正です" } });
        return;
      }

      const uniqueUsernames = [...new Set(memberUsernames)];
      const users = await prisma.user.findMany({ where: { username: { in: uniqueUsernames } } });
      if (users.length !== uniqueUsernames.length) {
        res
          .status(400)
          .json({ error: { code: "INVALID_INPUT", message: "存在しないユーザー名が含まれています" } });
        return;
      }

      const candidateIds = users.map((u) => u.id);
      const memberships = await prisma.workspaceMember.findMany({
        where: { workspaceId, userId: { in: candidateIds } },
      });
      if (memberships.length !== candidateIds.length) {
        res.status(400).json({
          error: { code: "INVALID_INPUT", message: "ワークスペースのメンバーでないユーザー名が含まれています" },
        });
        return;
      }

      memberIds = candidateIds.filter((id) => id !== req.user!.id);
    }
  }

  const channel = await prisma.channel.create({
    data: {
      workspaceId,
      name,
      type,
      createdBy: req.user!.id,
      members: {
        create: [req.user!.id, ...memberIds].map((userId) => ({ userId })),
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

workspacesRouter.delete(
  "/:workspaceId/members/:userId",
  requireWorkspaceMember,
  async (req, res) => {
    const workspaceId = String(req.params.workspaceId);
    const targetUserId = String(req.params.userId);

    if (req.workspaceMember!.role !== "owner") {
      res
        .status(403)
        .json({ error: { code: "FORBIDDEN", message: "オーナーのみキックできます" } });
      return;
    }

    const target = await prisma.workspaceMember.findUnique({
      where: { workspaceId_userId: { workspaceId, userId: targetUserId } },
    });
    if (!target) {
      res
        .status(404)
        .json({ error: { code: "NOT_FOUND", message: "対象ユーザーはメンバーではありません" } });
      return;
    }

    if (target.role === "owner") {
      res
        .status(403)
        .json({ error: { code: "FORBIDDEN", message: "オーナーをキックすることはできません" } });
      return;
    }

    await prisma.$transaction([
      prisma.channelMember.deleteMany({
        where: { userId: targetUserId, channel: { workspaceId } },
      }),
      prisma.workspaceMember.delete({
        where: { workspaceId_userId: { workspaceId, userId: targetUserId } },
      }),
    ]);

    res.status(200).json({ workspaceId, userId: targetUserId });
  },
);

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

workspacesRouter.get("/:workspaceId/unread", requireWorkspaceMember, async (req, res) => {
  const workspaceId = String(req.params.workspaceId);

  const channels = await listAccessibleChannels(workspaceId, req.user!.id);
  const badges = await Promise.all(
    channels.map((channel) => computeChannelBadge(req.user!.id, channel)),
  );

  res.status(200).json({ badges });
});

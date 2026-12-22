import { Router } from "express";
import { prisma } from "../lib/prisma.js";
import { getIo, userRoom } from "../lib/socket.js";
import { authenticate } from "../middleware/auth.js";
import { requireChannelAccess } from "../middleware/channel.js";

export const channelsRouter = Router();

channelsRouter.use(authenticate);

channelsRouter.post("/:channelId/read", requireChannelAccess, async (req, res) => {
  const channelId = String(req.params.channelId);
  const userId = req.user!.id;
  const now = new Date();

  // パブリックチャンネルはアクセスにchannel_membersの行を要求しないため、まだ行が
  // 無いユーザーも多い。既読操作時にupsertで作成することで、読み取り起点(last_read_at)を
  // 持たせる(認可はgetChannelAccess側でこのテーブルを見ないため、ここでの作成が
  // パブリックチャンネルの認可範囲を変えることはない)
  await prisma.channelMember.upsert({
    where: { channelId_userId: { channelId, userId } },
    update: { lastReadAt: now },
    create: { channelId, userId, lastReadAt: now },
  });

  getIo()
    ?.to(userRoom(userId))
    .emit("notification:new", { channelId, unreadCount: 0, mentionCount: 0 });

  res.status(200).json({ channelId, lastReadAt: now.toISOString() });
});

channelsRouter.delete("/:channelId", async (req, res) => {
  const channelId = String(req.params.channelId);

  const channel = await prisma.channel.findUnique({ where: { id: channelId } });
  if (!channel) {
    res.status(404).json({ error: { code: "NOT_FOUND", message: "チャンネルが見つかりません" } });
    return;
  }

  const membership = await prisma.workspaceMember.findUnique({
    where: { workspaceId_userId: { workspaceId: channel.workspaceId, userId: req.user!.id } },
  });
  if (!membership || membership.role !== "owner") {
    res
      .status(403)
      .json({ error: { code: "FORBIDDEN", message: "ワークスペースのオーナーのみチャンネルを削除できます" } });
    return;
  }

  await prisma.channel.delete({ where: { id: channelId } });

  res.status(200).json({ channel: { id: channelId } });
});

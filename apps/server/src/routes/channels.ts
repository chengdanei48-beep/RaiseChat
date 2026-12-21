import { Router } from "express";
import { prisma } from "../lib/prisma.js";
import { authenticate } from "../middleware/auth.js";

export const channelsRouter = Router();

channelsRouter.use(authenticate);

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

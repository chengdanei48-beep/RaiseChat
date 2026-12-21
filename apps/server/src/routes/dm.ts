import { Prisma } from "@prisma/client";
import { Router } from "express";
import { prisma } from "../lib/prisma.js";
import { authenticate } from "../middleware/auth.js";

export const dmRouter = Router();

dmRouter.use(authenticate);

function serializePartner(user: { id: string; username: string; displayName: string }) {
  return { id: user.id, username: user.username, displayName: user.displayName };
}

// 2人のuserIdを昇順でソートして連結した文字列。(workspaceId, dmKey)に一意制約を
// 張ることで、同時リクエストが来てもDMチャンネルが重複作成されないようにする
// (docs/database.md channels.dm_key参照)
function buildDmKey(userIdA: string, userIdB: string): string {
  return [userIdA, userIdB].sort().join(":");
}

function isUniqueConstraintViolation(err: unknown): boolean {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002";
}

async function restoreDmMembers(channelId: string, userIds: string[]): Promise<void> {
  await Promise.all(
    userIds.map((userId) =>
      prisma.channelMember.upsert({
        where: { channelId_userId: { channelId, userId } },
        update: {},
        create: { channelId, userId },
      }),
    ),
  );
}

dmRouter.post("/", async (req, res) => {
  const { workspaceId, userId: otherUserId } = req.body ?? {};

  if (typeof workspaceId !== "string" || typeof otherUserId !== "string") {
    res.status(400).json({ error: { code: "INVALID_INPUT", message: "workspaceId/userIdが不正です" } });
    return;
  }

  if (otherUserId === req.user!.id) {
    res
      .status(400)
      .json({ error: { code: "INVALID_INPUT", message: "自分自身とはDMを開始できません" } });
    return;
  }

  const [selfMembership, otherMembership] = await Promise.all([
    prisma.workspaceMember.findUnique({
      where: { workspaceId_userId: { workspaceId, userId: req.user!.id } },
    }),
    prisma.workspaceMember.findUnique({
      where: { workspaceId_userId: { workspaceId, userId: otherUserId } },
    }),
  ]);

  if (!selfMembership) {
    res
      .status(403)
      .json({ error: { code: "FORBIDDEN", message: "このワークスペースのメンバーではありません" } });
    return;
  }
  if (!otherMembership) {
    res.status(404).json({ error: { code: "NOT_FOUND", message: "相手が見つかりません" } });
    return;
  }

  const dmKey = buildDmKey(req.user!.id, otherUserId);
  const otherUser = await prisma.user.findUniqueOrThrow({ where: { id: otherUserId } });

  const existing = await prisma.channel.findUnique({
    where: { workspaceId_dmKey: { workspaceId, dmKey } },
  });
  if (existing) {
    // キック後の再招待等でchannel_membersの行が失われている場合に備え、
    // 既存DMを再利用する際は両者のchannel_membersを復元する
    await restoreDmMembers(existing.id, [req.user!.id, otherUserId]);
    res.status(200).json({
      channel: { id: existing.id, workspaceId, type: "dm", partner: serializePartner(otherUser) },
    });
    return;
  }

  try {
    const channel = await prisma.channel.create({
      data: {
        workspaceId,
        type: "dm",
        createdBy: req.user!.id,
        dmKey,
        members: { create: [{ userId: req.user!.id }, { userId: otherUserId }] },
      },
    });

    res.status(201).json({
      channel: { id: channel.id, workspaceId, type: "dm", partner: serializePartner(otherUser) },
    });
  } catch (err) {
    if (!isUniqueConstraintViolation(err)) throw err;

    // 同時リクエストで先にDMが作成された場合、それを再利用する
    const raceWinner = await prisma.channel.findUniqueOrThrow({
      where: { workspaceId_dmKey: { workspaceId, dmKey } },
    });
    await restoreDmMembers(raceWinner.id, [req.user!.id, otherUserId]);
    res.status(200).json({
      channel: {
        id: raceWinner.id,
        workspaceId,
        type: "dm",
        partner: serializePartner(otherUser),
      },
    });
  }
});

dmRouter.get("/", async (req, res) => {
  const workspaceId = String(req.query.workspaceId ?? "");

  const membership = await prisma.workspaceMember.findUnique({
    where: { workspaceId_userId: { workspaceId, userId: req.user!.id } },
  });
  if (!membership) {
    res
      .status(403)
      .json({ error: { code: "FORBIDDEN", message: "このワークスペースのメンバーではありません" } });
    return;
  }

  const channels = await prisma.channel.findMany({
    where: { workspaceId, type: "dm", members: { some: { userId: req.user!.id } } },
    include: { members: { include: { user: true } } },
  });

  res.status(200).json({
    channels: channels.map((c) => {
      const partnerMember = c.members.find((m) => m.userId !== req.user!.id);
      return {
        id: c.id,
        workspaceId: c.workspaceId,
        type: "dm",
        partner: partnerMember ? serializePartner(partnerMember.user) : null,
      };
    }),
  });
});

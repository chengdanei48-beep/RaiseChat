import { prisma } from "./prisma.js";
import { getIo, userRoom } from "./socket.js";

export interface ChannelBadge {
  channelId: string;
  unreadCount: number;
  mentionCount: number;
}

type ChannelRef = { id: string; workspaceId: string; type: string };

/**
 * 未読集計の起点となる日時を求める。channel_membersに行があればlast_read_at
 * (未読読でもnullなら参加日時)を使う。パブリックチャンネルで行が無い場合(まだ一度も
 * 既読操作をしていない)は、workspace_membersの参加日時を起点のフォールバックとする
 * (private/dmは認可上必ずchannel_membersの行を持つため、このフォールバックは発生しない)。
 */
async function resolveSince(userId: string, channel: ChannelRef): Promise<Date | null> {
  const member = await prisma.channelMember.findUnique({
    where: { channelId_userId: { channelId: channel.id, userId } },
  });
  if (member) return member.lastReadAt ?? member.joinedAt;

  if (channel.type === "public") {
    const workspaceMember = await prisma.workspaceMember.findUnique({
      where: { workspaceId_userId: { workspaceId: channel.workspaceId, userId } },
    });
    return workspaceMember?.joinedAt ?? null;
  }

  return null;
}

export async function computeChannelBadge(userId: string, channel: ChannelRef): Promise<ChannelBadge> {
  const since = await resolveSince(userId, channel);
  const createdAfter = since ? { createdAt: { gt: since } } : {};

  const [unreadCount, mentionCount] = await Promise.all([
    prisma.message.count({
      where: {
        channelId: channel.id,
        isDeleted: false,
        userId: { not: userId },
        ...createdAfter,
      },
    }),
    prisma.mention.count({
      where: {
        mentionedUserId: userId,
        message: { channelId: channel.id, isDeleted: false },
        ...createdAfter,
      },
    }),
  ]);

  return { channelId: channel.id, unreadCount, mentionCount };
}

/**
 * メッセージ投稿時、投稿者以外の受信対象ユーザー(パブリックチャンネルはワークスペース
 * メンバー全員、それ以外は既存のchannel_members)へ、そのチャンネルの最新の未読・
 * メンション件数を`notification:new`でリアルタイム配信する(F-017)。
 */
export async function notifyChannelActivity(channel: ChannelRef, excludeUserId: string): Promise<void> {
  const io = getIo();
  if (!io) return;

  const recipientIds =
    channel.type === "public"
      ? (
          await prisma.workspaceMember.findMany({
            where: { workspaceId: channel.workspaceId },
            select: { userId: true },
          })
        ).map((m) => m.userId)
      : (
          await prisma.channelMember.findMany({
            where: { channelId: channel.id },
            select: { userId: true },
          })
        ).map((m) => m.userId);

  const targets = recipientIds.filter((id) => id !== excludeUserId);

  await Promise.all(
    targets.map(async (userId) => {
      const badge = await computeChannelBadge(userId, channel);
      io.to(userRoom(userId)).emit("notification:new", badge);
    }),
  );
}

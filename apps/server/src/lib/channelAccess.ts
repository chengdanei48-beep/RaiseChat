import { prisma } from "./prisma.js";

export type ChannelAccessResult =
  | { ok: true; channel: { id: string; workspaceId: string; type: string } }
  | { ok: false; status: 404 | 403; code: "NOT_FOUND" | "FORBIDDEN"; message: string };

/**
 * パブリックチャンネルはワークスペースメンバー全員、それ以外(private/dm)は
 * channel_membersに存在するユーザーのみアクセスできる(docs/api.md「チャンネル認可ミドルウェア」)。
 */
export async function getChannelAccess(
  userId: string,
  channelId: string,
): Promise<ChannelAccessResult> {
  const channel = await prisma.channel.findUnique({ where: { id: channelId } });
  if (!channel) {
    return { ok: false, status: 404, code: "NOT_FOUND", message: "チャンネルが見つかりません" };
  }

  const hasAccess =
    channel.type === "public"
      ? await prisma.workspaceMember.findUnique({
          where: { workspaceId_userId: { workspaceId: channel.workspaceId, userId } },
        })
      : await prisma.channelMember.findUnique({
          where: { channelId_userId: { channelId, userId } },
        });

  if (!hasAccess) {
    return {
      ok: false,
      status: 403,
      code: "FORBIDDEN",
      message: "このチャンネルにアクセスできません",
    };
  }

  return { ok: true, channel: { id: channel.id, workspaceId: channel.workspaceId, type: channel.type } };
}

/**
 * ワークスペース内で、ユーザーがアクセス可能な全チャンネル(パブリックチャンネル全て、
 * および自分がchannel_membersに存在するprivate/dmチャンネル)を返す。
 * メッセージ検索(F-016)・未読/メンション件数集計(F-017)で共通利用する。
 */
export async function listAccessibleChannels(
  workspaceId: string,
  userId: string,
): Promise<{ id: string; workspaceId: string; type: string; name: string | null }[]> {
  return prisma.channel.findMany({
    where: {
      workspaceId,
      OR: [{ type: "public" }, { members: { some: { userId } } }],
    },
  });
}

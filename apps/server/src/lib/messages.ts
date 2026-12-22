import type { Prisma } from "@prisma/client";
import { prisma } from "./prisma.js";
import { channelRoom, getIo } from "./socket.js";
import { listAccessibleChannels } from "./channelAccess.js";
import { saveMentionsForMessage } from "./mentions.js";
import { notifyChannelActivity } from "./notifications.js";
import {
  isValidAttachmentFileType,
  isValidAttachmentUrl,
  isValidMessageContent,
} from "./validation.js";

const messageWithUser = {
  include: {
    user: true,
    reactions: true,
    attachments: true,
    _count: { select: { replies: true } },
  },
} as const;

type MessageWithUser = Prisma.MessageGetPayload<typeof messageWithUser>;

export interface SerializedReaction {
  emoji: string;
  userIds: string[];
}

export interface SerializedAttachment {
  url: string;
  fileType: string;
}

export interface SerializedMessage {
  id: string;
  channelId: string;
  userId: string;
  username: string;
  displayName: string;
  content: string;
  isEdited: boolean;
  isDeleted: boolean;
  createdAt: string;
  reactions: SerializedReaction[];
  attachments: SerializedAttachment[];
  parentMessageId: string | null;
  replyCount: number;
}

function summarizeReactions(reactions: { emoji: string; userId: string }[]): SerializedReaction[] {
  const byEmoji = new Map<string, string[]>();
  for (const r of reactions) {
    const userIds = byEmoji.get(r.emoji) ?? [];
    userIds.push(r.userId);
    byEmoji.set(r.emoji, userIds);
  }
  return Array.from(byEmoji.entries())
    .map(([emoji, userIds]) => ({ emoji, userIds }))
    .sort((a, b) => a.emoji.localeCompare(b.emoji));
}

export function serializeMessage(message: MessageWithUser): SerializedMessage {
  return {
    id: message.id,
    channelId: message.channelId,
    userId: message.userId,
    username: message.user.username,
    displayName: message.user.displayName,
    content: message.isDeleted ? "" : message.content,
    isEdited: message.isEdited,
    isDeleted: message.isDeleted,
    createdAt: message.createdAt.toISOString(),
    reactions: summarizeReactions(message.reactions),
    attachments: message.isDeleted
      ? []
      : message.attachments.map((a) => ({ url: a.url, fileType: a.fileType })),
    parentMessageId: message.parentMessageId,
    replyCount: message._count.replies,
  };
}

export async function fetchMessages(
  channelId: string,
  options: { before?: Date; after?: Date; limit: number },
): Promise<SerializedMessage[]> {
  // スレッド返信(parentMessageIdがnullでないもの)はチャンネル本体の一覧には含めない
  // (返信件数のみreplyCountで表示し、本文はスレッドパネル用のAPIで取得する。docs/api.md Phase 8参照)
  if (options.after) {
    const messages = await prisma.message.findMany({
      where: { channelId, parentMessageId: null, createdAt: { gt: options.after } },
      orderBy: { createdAt: "asc" },
      take: options.limit,
      ...messageWithUser,
    });
    return messages.map(serializeMessage);
  }

  const messages = await prisma.message.findMany({
    where: {
      channelId,
      parentMessageId: null,
      ...(options.before ? { createdAt: { lt: options.before } } : {}),
    },
    orderBy: { createdAt: "desc" },
    take: options.limit,
    ...messageWithUser,
  });

  return messages.reverse().map(serializeMessage);
}

export async function fetchReplies(parentMessageId: string): Promise<SerializedMessage[]> {
  const replies = await prisma.message.findMany({
    where: { parentMessageId },
    orderBy: { createdAt: "asc" },
    ...messageWithUser,
  });
  return replies.map(serializeMessage);
}

export interface SearchResult {
  message: SerializedMessage;
  channel: { id: string; name: string | null; type: string };
}

const SEARCH_RESULT_LIMIT = 50;

/**
 * ワークスペース内で自分がアクセス可能なチャンネル・DMのメッセージのみを対象に、
 * キーワード(部分一致・大小文字区別なし)で検索する(F-016)。
 */
export async function searchMessages(
  workspaceId: string,
  userId: string,
  query: string,
): Promise<SearchResult[]> {
  const channels = await listAccessibleChannels(workspaceId, userId);
  if (channels.length === 0) return [];

  const channelById = new Map(channels.map((c) => [c.id, c]));

  const messages = await prisma.message.findMany({
    where: {
      channelId: { in: channels.map((c) => c.id) },
      isDeleted: false,
      content: { contains: query, mode: "insensitive" },
    },
    orderBy: { createdAt: "desc" },
    take: SEARCH_RESULT_LIMIT,
    ...messageWithUser,
  });

  return messages.map((m) => {
    const channel = channelById.get(m.channelId);
    return {
      message: serializeMessage(m),
      channel: { id: m.channelId, name: channel?.name ?? null, type: channel?.type ?? "" },
    };
  });
}

export async function findMessageById(messageId: string) {
  return prisma.message.findUnique({ where: { id: messageId } });
}

export async function fetchSerializedMessageById(
  messageId: string,
): Promise<SerializedMessage | null> {
  const message = await prisma.message.findUnique({ where: { id: messageId }, ...messageWithUser });
  return message ? serializeMessage(message) : null;
}

export type MessageBodyResult =
  | { ok: true; content: string; attachment?: { url: string; fileType: "image" | "video" } }
  | { ok: false; status: 400; code: "INVALID_INPUT"; message: string };

/**
 * メッセージ本文・添付の組み合わせを検証する。添付がある場合のみ本文を空にできる
 * (画像・動画のみの投稿を許可するため、docs/api.md Phase 8b参照)。
 */
export function validateMessageBody(content: unknown, attachment: unknown): MessageBodyResult {
  if (attachment !== undefined && attachment !== null) {
    if (typeof attachment !== "object") {
      return { ok: false, status: 400, code: "INVALID_INPUT", message: "添付の形式が不正です" };
    }
    const { url, fileType } = attachment as { url?: unknown; fileType?: unknown };
    if (!isValidAttachmentUrl(url) || !isValidAttachmentFileType(fileType)) {
      return { ok: false, status: 400, code: "INVALID_INPUT", message: "添付の形式が不正です" };
    }
    if (content !== undefined && content !== null && content !== "" && !isValidMessageContent(content)) {
      return { ok: false, status: 400, code: "INVALID_INPUT", message: "本文の形式が不正です" };
    }
    return { ok: true, content: typeof content === "string" ? content : "", attachment: { url, fileType } };
  }

  if (!isValidMessageContent(content)) {
    return { ok: false, status: 400, code: "INVALID_INPUT", message: "本文の形式が不正です" };
  }
  return { ok: true, content };
}

export type ReplyTargetResult =
  | { ok: true }
  | { ok: false; status: 404 | 400; code: "NOT_FOUND" | "INVALID_INPUT"; message: string };

/**
 * スレッド返信の送信先(:parentId)が、同じチャンネルに属するトップレベルの
 * メッセージであることを確認する(スレッドは1階層のみ、docs/api.md Phase 8参照)。
 */
export async function validateReplyTarget(
  channelId: string,
  parentMessageId: string,
): Promise<ReplyTargetResult> {
  const parent = await findMessageById(parentMessageId);
  if (!parent || parent.channelId !== channelId) {
    return { ok: false, status: 404, code: "NOT_FOUND", message: "親メッセージが見つかりません" };
  }
  if (parent.parentMessageId !== null) {
    return {
      ok: false,
      status: 400,
      code: "INVALID_INPUT",
      message: "返信に対して返信することはできません",
    };
  }
  return { ok: true };
}

function broadcastMessageUpdate(message: SerializedMessage) {
  getIo()?.to(channelRoom(message.channelId)).emit("message:update", { message });
}

/**
 * メッセージ(トップレベル、またはparentMessageId指定時はスレッド返信)を保存し、
 * Socket.ioサーバーが起動していればチャンネルルームへ配信する
 * (REST/Socket.ioのどちらから送信された場合でも共通の処理にする)。
 */
export async function createMessage(params: {
  channelId: string;
  userId: string;
  content: string;
  parentMessageId?: string;
  attachment?: { url: string; fileType: "image" | "video" };
  channel?: { workspaceId: string; type: string };
}): Promise<SerializedMessage> {
  const message = await prisma.message.create({
    data: {
      channelId: params.channelId,
      userId: params.userId,
      content: params.content,
      parentMessageId: params.parentMessageId,
      attachments: params.attachment ? { create: [params.attachment] } : undefined,
    },
    ...messageWithUser,
  });

  const serialized = serializeMessage(message);

  if (serialized.parentMessageId) {
    getIo()?.to(channelRoom(params.channelId)).emit("thread:reply", { message: serialized });

    // チャンネル本体に表示する親メッセージのreplyCountをリアルタイムに更新する
    const parent = await prisma.message.findUnique({
      where: { id: serialized.parentMessageId },
      ...messageWithUser,
    });
    if (parent) broadcastMessageUpdate(serializeMessage(parent));
  } else {
    getIo()?.to(channelRoom(params.channelId)).emit("message:new", { message: serialized });
  }

  // メンション保存の失敗で、既に保存・配信済みの送信自体を失敗扱いにしない
  try {
    await saveMentionsForMessage({
      messageId: message.id,
      channelId: params.channelId,
      content: params.content,
    });
  } catch {
    // Prismaのエラーにはクエリ引数(メッセージ本文を含む)が含まれ得るため、
    // 生のエラーオブジェクトは出力せずメッセージIDのみ記録する
    console.error(`メンションの保存に失敗しました(messageId=${message.id})`);
  }

  // 通知配信(F-017)の失敗で、既に保存・配信済みの送信自体を失敗扱いにしない
  try {
    const channel = params.channel
      ? { id: params.channelId, workspaceId: params.channel.workspaceId, type: params.channel.type }
      : await prisma.channel.findUnique({ where: { id: params.channelId } });
    if (channel) {
      await notifyChannelActivity(channel, params.userId);
    }
  } catch {
    console.error(`通知の配信に失敗しました(messageId=${message.id})`);
  }

  return serialized;
}

export async function updateMessageContent(
  messageId: string,
  content: string,
): Promise<SerializedMessage> {
  const message = await prisma.message.update({
    where: { id: messageId },
    data: { content, isEdited: true },
    ...messageWithUser,
  });

  const serialized = serializeMessage(message);
  broadcastMessageUpdate(serialized);
  return serialized;
}

export async function softDeleteMessage(messageId: string): Promise<SerializedMessage> {
  const message = await prisma.message.update({
    where: { id: messageId },
    data: { isDeleted: true },
    ...messageWithUser,
  });

  const serialized = serializeMessage(message);
  broadcastMessageUpdate(serialized);
  return serialized;
}

/**
 * 既に同じユーザー・同じ絵文字でリアクション済みなら削除(トグルオフ)、
 * なければ追加する(トグルオン)。
 */
export async function toggleReaction(
  channelId: string,
  messageId: string,
  userId: string,
  emoji: string,
): Promise<SerializedReaction[]> {
  const existing = await prisma.reaction.findUnique({
    where: { messageId_userId_emoji: { messageId, userId, emoji } },
  });

  if (existing) {
    await prisma.reaction.delete({ where: { id: existing.id } });
  } else {
    await prisma.reaction.create({ data: { messageId, userId, emoji } });
  }

  const reactions = await prisma.reaction.findMany({ where: { messageId } });
  const serialized = summarizeReactions(reactions);

  getIo()?.to(channelRoom(channelId)).emit("reaction:add", { messageId, reactions: serialized });

  return serialized;
}

import type { Prisma } from "@prisma/client";
import { prisma } from "./prisma.js";
import { channelRoom, getIo } from "./socket.js";
import { saveMentionsForMessage } from "./mentions.js";

const messageWithUser = {
  include: { user: true, reactions: true },
} as const;

type MessageWithUser = Prisma.MessageGetPayload<typeof messageWithUser>;

export interface SerializedReaction {
  emoji: string;
  userIds: string[];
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
  };
}

export async function fetchMessages(
  channelId: string,
  options: { before?: Date; after?: Date; limit: number },
): Promise<SerializedMessage[]> {
  if (options.after) {
    const messages = await prisma.message.findMany({
      where: { channelId, createdAt: { gt: options.after } },
      orderBy: { createdAt: "asc" },
      take: options.limit,
      ...messageWithUser,
    });
    return messages.map(serializeMessage);
  }

  const messages = await prisma.message.findMany({
    where: {
      channelId,
      ...(options.before ? { createdAt: { lt: options.before } } : {}),
    },
    orderBy: { createdAt: "desc" },
    take: options.limit,
    ...messageWithUser,
  });

  return messages.reverse().map(serializeMessage);
}

export async function findMessageById(messageId: string) {
  return prisma.message.findUnique({ where: { id: messageId } });
}

function broadcastMessageUpdate(message: SerializedMessage) {
  getIo()?.to(channelRoom(message.channelId)).emit("message:update", { message });
}

/**
 * メッセージを保存し、Socket.ioサーバーが起動していればチャンネルルームへ配信する
 * (REST/Socket.ioのどちらから送信された場合でも共通の処理にする)。
 */
export async function createMessage(params: {
  channelId: string;
  userId: string;
  content: string;
}): Promise<SerializedMessage> {
  const message = await prisma.message.create({
    data: {
      channelId: params.channelId,
      userId: params.userId,
      content: params.content,
    },
    ...messageWithUser,
  });

  const serialized = serializeMessage(message);
  getIo()?.to(channelRoom(params.channelId)).emit("message:new", { message: serialized });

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

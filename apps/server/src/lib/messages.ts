import type { Prisma } from "@prisma/client";
import { prisma } from "./prisma.js";
import { channelRoom, getIo } from "./socket.js";

const messageWithUser = {
  include: { user: true },
} as const;

type MessageWithUser = Prisma.MessageGetPayload<typeof messageWithUser>;

export interface SerializedMessage {
  id: string;
  channelId: string;
  userId: string;
  username: string;
  displayName: string;
  content: string;
  createdAt: string;
}

export function serializeMessage(message: MessageWithUser): SerializedMessage {
  return {
    id: message.id,
    channelId: message.channelId,
    userId: message.userId,
    username: message.user.username,
    displayName: message.user.displayName,
    content: message.content,
    createdAt: message.createdAt.toISOString(),
  };
}

export async function fetchMessages(
  channelId: string,
  options: { before?: Date; limit: number },
): Promise<SerializedMessage[]> {
  const messages = await prisma.message.findMany({
    where: {
      channelId,
      isDeleted: false,
      ...(options.before ? { createdAt: { lt: options.before } } : {}),
    },
    orderBy: { createdAt: "desc" },
    take: options.limit,
    ...messageWithUser,
  });

  return messages.reverse().map(serializeMessage);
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

  return serialized;
}

import type { Server, Socket } from "socket.io";
import { verifyAuthToken, type AuthTokenPayload } from "./lib/jwt.js";
import { getChannelAccess } from "./lib/channelAccess.js";
import { createMessage, validateMessageBody, validateReplyTarget } from "./lib/messages.js";
import { channelRoom, userRoom } from "./lib/socket.js";

function emitError(socket: Socket, code: string, message: string) {
  socket.emit("error", { code, message });
}

function getUser(socket: Socket): AuthTokenPayload {
  return (socket.data as { user: AuthTokenPayload }).user;
}

export function registerSocketHandlers(io: Server) {
  io.use((socket, next) => {
    const token = socket.handshake.auth?.token;
    if (typeof token !== "string") {
      next(new Error("UNAUTHORIZED"));
      return;
    }
    try {
      (socket.data as { user: AuthTokenPayload }).user = verifyAuthToken(token);
      next();
    } catch {
      next(new Error("UNAUTHORIZED"));
    }
  });

  io.on("connection", (socket) => {
    // 個人宛の通知(notification:new、F-017)を配信するためのルーム
    socket.join(userRoom(getUser(socket).id));

    socket.on("channel:join", async (payload: { channelId?: unknown }) => {
      const channelId = String(payload?.channelId ?? "");
      const result = await getChannelAccess(getUser(socket).id, channelId);
      if (!result.ok) {
        emitError(socket, result.code, result.message);
        return;
      }
      socket.join(channelRoom(channelId));
    });

    socket.on(
      "message:send",
      async (payload: { channelId?: unknown; content?: unknown; attachment?: unknown }) => {
        const channelId = String(payload?.channelId ?? "");

        const result = await getChannelAccess(getUser(socket).id, channelId);
        if (!result.ok) {
          emitError(socket, result.code, result.message);
          return;
        }

        const body = validateMessageBody(payload?.content, payload?.attachment);
        if (!body.ok) {
          emitError(socket, body.code, body.message);
          return;
        }

        await createMessage({
          channelId,
          userId: getUser(socket).id,
          content: body.content,
          attachment: body.attachment,
          channel: { workspaceId: result.channel.workspaceId, type: result.channel.type },
        });
      },
    );

    socket.on(
      "thread:reply:send",
      async (payload: {
        channelId?: unknown;
        parentMessageId?: unknown;
        content?: unknown;
        attachment?: unknown;
      }) => {
        const channelId = String(payload?.channelId ?? "");
        const parentMessageId = String(payload?.parentMessageId ?? "");

        const result = await getChannelAccess(getUser(socket).id, channelId);
        if (!result.ok) {
          emitError(socket, result.code, result.message);
          return;
        }

        const body = validateMessageBody(payload?.content, payload?.attachment);
        if (!body.ok) {
          emitError(socket, body.code, body.message);
          return;
        }

        const target = await validateReplyTarget(channelId, parentMessageId);
        if (!target.ok) {
          emitError(socket, target.code, target.message);
          return;
        }

        await createMessage({
          channelId,
          userId: getUser(socket).id,
          content: body.content,
          attachment: body.attachment,
          parentMessageId,
          channel: { workspaceId: result.channel.workspaceId, type: result.channel.type },
        });
      },
    );
  });
}

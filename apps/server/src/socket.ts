import type { Server, Socket } from "socket.io";
import { verifyAuthToken, type AuthTokenPayload } from "./lib/jwt.js";
import { getChannelAccess } from "./lib/channelAccess.js";
import { createMessage, validateReplyTarget } from "./lib/messages.js";
import { isValidMessageContent } from "./lib/validation.js";
import { channelRoom } from "./lib/socket.js";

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
    socket.on("channel:join", async (payload: { channelId?: unknown }) => {
      const channelId = String(payload?.channelId ?? "");
      const result = await getChannelAccess(getUser(socket).id, channelId);
      if (!result.ok) {
        emitError(socket, result.code, result.message);
        return;
      }
      socket.join(channelRoom(channelId));
    });

    socket.on("message:send", async (payload: { channelId?: unknown; content?: unknown }) => {
      const channelId = String(payload?.channelId ?? "");
      const content = payload?.content;

      const result = await getChannelAccess(getUser(socket).id, channelId);
      if (!result.ok) {
        emitError(socket, result.code, result.message);
        return;
      }

      if (!isValidMessageContent(content)) {
        emitError(socket, "INVALID_INPUT", "本文の形式が不正です");
        return;
      }

      await createMessage({ channelId, userId: getUser(socket).id, content });
    });

    socket.on(
      "thread:reply:send",
      async (payload: { channelId?: unknown; parentMessageId?: unknown; content?: unknown }) => {
        const channelId = String(payload?.channelId ?? "");
        const parentMessageId = String(payload?.parentMessageId ?? "");
        const content = payload?.content;

        const result = await getChannelAccess(getUser(socket).id, channelId);
        if (!result.ok) {
          emitError(socket, result.code, result.message);
          return;
        }

        if (!isValidMessageContent(content)) {
          emitError(socket, "INVALID_INPUT", "本文の形式が不正です");
          return;
        }

        const target = await validateReplyTarget(channelId, parentMessageId);
        if (!target.ok) {
          emitError(socket, target.code, target.message);
          return;
        }

        await createMessage({ channelId, userId: getUser(socket).id, content, parentMessageId });
      },
    );
  });
}

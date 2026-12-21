import { Router, type NextFunction, type Request, type Response } from "express";
import { getChannelAccess } from "../lib/channelAccess.js";
import {
  findMessageById,
  softDeleteMessage,
  toggleReaction,
  updateMessageContent,
} from "../lib/messages.js";
import { isValidEmoji, isValidMessageContent } from "../lib/validation.js";
import { authenticate } from "../middleware/auth.js";

export const messageActionsRouter = Router();

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      targetMessage?: { id: string; channelId: string; userId: string; isDeleted: boolean };
    }
  }
}

messageActionsRouter.use(authenticate);

async function requireMessageAccess(req: Request, res: Response, next: NextFunction) {
  const messageId = String(req.params.messageId);
  const message = await findMessageById(messageId);
  if (!message) {
    res.status(404).json({ error: { code: "NOT_FOUND", message: "メッセージが見つかりません" } });
    return;
  }

  const access = await getChannelAccess(req.user!.id, message.channelId);
  if (!access.ok) {
    res.status(access.status).json({ error: { code: access.code, message: access.message } });
    return;
  }

  req.targetMessage = {
    id: message.id,
    channelId: message.channelId,
    userId: message.userId,
    isDeleted: message.isDeleted,
  };
  next();
}

function requireNotDeleted(req: Request, res: Response): boolean {
  if (req.targetMessage!.isDeleted) {
    res
      .status(409)
      .json({ error: { code: "MESSAGE_DELETED", message: "削除済みのメッセージです" } });
    return false;
  }
  return true;
}

messageActionsRouter.use("/:messageId", requireMessageAccess);

function requireOwnMessage(req: Request, res: Response): boolean {
  if (req.targetMessage!.userId !== req.user!.id) {
    res
      .status(403)
      .json({ error: { code: "FORBIDDEN", message: "自分が投稿したメッセージではありません" } });
    return false;
  }
  return true;
}

messageActionsRouter.put("/:messageId", async (req, res) => {
  if (!requireOwnMessage(req, res)) return;
  if (!requireNotDeleted(req, res)) return;

  const { content } = req.body ?? {};
  if (!isValidMessageContent(content)) {
    res.status(400).json({ error: { code: "INVALID_INPUT", message: "本文の形式が不正です" } });
    return;
  }

  const message = await updateMessageContent(req.targetMessage!.id, content);
  res.status(200).json({ message });
});

messageActionsRouter.delete("/:messageId", async (req, res) => {
  if (!requireOwnMessage(req, res)) return;

  const message = await softDeleteMessage(req.targetMessage!.id);
  res.status(200).json({ message });
});

messageActionsRouter.post("/:messageId/reactions", async (req, res) => {
  if (!requireNotDeleted(req, res)) return;

  const { emoji } = req.body ?? {};
  if (!isValidEmoji(emoji)) {
    res.status(400).json({ error: { code: "INVALID_INPUT", message: "emojiの形式が不正です" } });
    return;
  }

  const reactions = await toggleReaction(
    req.targetMessage!.channelId,
    req.targetMessage!.id,
    req.user!.id,
    emoji,
  );
  res.status(200).json({ reactions });
});

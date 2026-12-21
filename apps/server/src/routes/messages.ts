import { Router, type Request } from "express";
import { isValidMessageContent } from "../lib/validation.js";
import {
  createMessage,
  fetchMessages,
  fetchReplies,
  fetchSerializedMessageById,
  validateReplyTarget,
} from "../lib/messages.js";
import { authenticate } from "../middleware/auth.js";
import { requireChannelAccess } from "../middleware/channel.js";

export const messagesRouter = Router({ mergeParams: true });

messagesRouter.use(authenticate, requireChannelAccess);

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 100;

messagesRouter.get("/", async (req: Request<{ channelId: string }>, res) => {
  const channelId = String(req.params.channelId);

  const after = typeof req.query.after === "string" ? new Date(req.query.after) : undefined;
  if (after && Number.isNaN(after.getTime())) {
    res.status(400).json({ error: { code: "INVALID_INPUT", message: "afterの形式が不正です" } });
    return;
  }

  // afterが指定されている場合、beforeは無視する(docs/api.md参照)ため、
  // beforeの形式チェックもafterが無いときだけ行う
  const before =
    !after && typeof req.query.before === "string" ? new Date(req.query.before) : undefined;
  if (before && Number.isNaN(before.getTime())) {
    res.status(400).json({ error: { code: "INVALID_INPUT", message: "beforeの形式が不正です" } });
    return;
  }

  const rawLimit = typeof req.query.limit === "string" ? Number(req.query.limit) : undefined;
  const limit =
    rawLimit !== undefined && Number.isInteger(rawLimit) && rawLimit > 0
      ? Math.min(rawLimit, MAX_LIMIT)
      : DEFAULT_LIMIT;

  const messages = await fetchMessages(channelId, { before, after, limit });
  res.status(200).json({ messages });
});

messagesRouter.post("/", async (req: Request<{ channelId: string }>, res) => {
  const channelId = String(req.params.channelId);
  const { content } = req.body ?? {};

  if (!isValidMessageContent(content)) {
    res.status(400).json({ error: { code: "INVALID_INPUT", message: "本文の形式が不正です" } });
    return;
  }

  const message = await createMessage({ channelId, userId: req.user!.id, content });
  res.status(201).json({ message });
});

messagesRouter.get(
  "/:parentId/replies",
  async (req: Request<{ channelId: string; parentId: string }>, res) => {
    const channelId = String(req.params.channelId);
    const parentId = String(req.params.parentId);

    const target = await validateReplyTarget(channelId, parentId);
    if (!target.ok) {
      res.status(target.status).json({ error: { code: target.code, message: target.message } });
      return;
    }

    const parentMessage = await fetchSerializedMessageById(parentId);
    const replies = await fetchReplies(parentId);
    res.status(200).json({ parentMessage, replies });
  },
);

messagesRouter.post(
  "/:parentId/replies",
  async (req: Request<{ channelId: string; parentId: string }>, res) => {
    const channelId = String(req.params.channelId);
    const parentId = String(req.params.parentId);
    const { content } = req.body ?? {};

    if (!isValidMessageContent(content)) {
      res.status(400).json({ error: { code: "INVALID_INPUT", message: "本文の形式が不正です" } });
      return;
    }

    const target = await validateReplyTarget(channelId, parentId);
    if (!target.ok) {
      res.status(target.status).json({ error: { code: target.code, message: target.message } });
      return;
    }

    const message = await createMessage({
      channelId,
      userId: req.user!.id,
      content,
      parentMessageId: parentId,
    });
    res.status(201).json({ message });
  },
);

import { Router, type Request } from "express";
import { isValidMessageContent } from "../lib/validation.js";
import { createMessage, fetchMessages } from "../lib/messages.js";
import { authenticate } from "../middleware/auth.js";
import { requireChannelAccess } from "../middleware/channel.js";

export const messagesRouter = Router({ mergeParams: true });

messagesRouter.use(authenticate, requireChannelAccess);

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 100;

messagesRouter.get("/", async (req: Request<{ channelId: string }>, res) => {
  const channelId = String(req.params.channelId);

  const before = typeof req.query.before === "string" ? new Date(req.query.before) : undefined;
  if (before && Number.isNaN(before.getTime())) {
    res.status(400).json({ error: { code: "INVALID_INPUT", message: "beforeの形式が不正です" } });
    return;
  }

  const rawLimit = typeof req.query.limit === "string" ? Number(req.query.limit) : undefined;
  const limit =
    rawLimit !== undefined && Number.isInteger(rawLimit) && rawLimit > 0
      ? Math.min(rawLimit, MAX_LIMIT)
      : DEFAULT_LIMIT;

  const messages = await fetchMessages(channelId, { before, limit });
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

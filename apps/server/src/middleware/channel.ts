import type { NextFunction, Request, Response } from "express";
import { getChannelAccess } from "../lib/channelAccess.js";

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      channel?: { id: string; workspaceId: string; type: string };
    }
  }
}

export async function requireChannelAccess(req: Request, res: Response, next: NextFunction) {
  const channelId = String(req.params.channelId);
  const result = await getChannelAccess(req.user!.id, channelId);

  if (!result.ok) {
    res.status(result.status).json({ error: { code: result.code, message: result.message } });
    return;
  }

  req.channel = result.channel;
  next();
}

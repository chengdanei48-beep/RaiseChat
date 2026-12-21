import type { NextFunction, Request, Response } from "express";
import { prisma } from "../lib/prisma.js";

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      workspaceMember?: { role: string };
    }
  }
}

export async function requireWorkspaceMember(req: Request, res: Response, next: NextFunction) {
  const workspaceId = String(req.params.workspaceId);

  const workspace = await prisma.workspace.findUnique({ where: { id: workspaceId } });
  if (!workspace) {
    res.status(404).json({ error: { code: "NOT_FOUND", message: "ワークスペースが見つかりません" } });
    return;
  }

  const member = await prisma.workspaceMember.findUnique({
    where: { workspaceId_userId: { workspaceId, userId: req.user!.id } },
  });
  if (!member) {
    res
      .status(403)
      .json({ error: { code: "FORBIDDEN", message: "このワークスペースのメンバーではありません" } });
    return;
  }

  req.workspaceMember = { role: member.role };
  next();
}

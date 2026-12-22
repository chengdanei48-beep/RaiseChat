import { Router } from "express";
import { prisma } from "../lib/prisma.js";
import { searchMessages } from "../lib/messages.js";
import { authenticate } from "../middleware/auth.js";

export const searchRouter = Router();

searchRouter.use(authenticate);

const MAX_QUERY_LENGTH = 200;

searchRouter.get("/", async (req, res) => {
  const workspaceId = typeof req.query.workspaceId === "string" ? req.query.workspaceId : "";
  const q = typeof req.query.q === "string" ? req.query.q.trim() : "";

  if (!workspaceId) {
    res.status(400).json({ error: { code: "INVALID_INPUT", message: "workspaceIdは必須です" } });
    return;
  }
  if (q.length < 1 || q.length > MAX_QUERY_LENGTH) {
    res.status(400).json({
      error: { code: "INVALID_INPUT", message: "検索キーワードは1〜200文字で指定してください" },
    });
    return;
  }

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

  const results = await searchMessages(workspaceId, req.user!.id, q);
  res.status(200).json({ results });
});

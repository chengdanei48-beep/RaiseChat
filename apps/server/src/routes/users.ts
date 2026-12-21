import { Router } from "express";
import { prisma } from "../lib/prisma.js";
import { isValidAvatarUrl, isValidDisplayName, isValidStatus } from "../lib/validation.js";
import { authenticate } from "../middleware/auth.js";

export const usersRouter = Router();

usersRouter.use(authenticate);

function serializeUser(user: {
  id: string;
  username: string;
  displayName: string;
  status: string | null;
  avatarUrl: string | null;
}) {
  return {
    id: user.id,
    username: user.username,
    displayName: user.displayName,
    status: user.status,
    avatarUrl: user.avatarUrl,
  };
}

usersRouter.get("/me", async (req, res) => {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: req.user!.id } });
  res.status(200).json({ user: serializeUser(user) });
});

usersRouter.put("/me", async (req, res) => {
  const { displayName, status, avatarUrl } = req.body ?? {};
  const data: { displayName?: string; status?: string | null; avatarUrl?: string | null } = {};

  if (displayName !== undefined) {
    if (!isValidDisplayName(displayName)) {
      res
        .status(400)
        .json({ error: { code: "INVALID_INPUT", message: "表示名の形式が不正です" } });
      return;
    }
    data.displayName = displayName;
  }

  if (status !== undefined) {
    if (status !== null && status !== "" && !isValidStatus(status)) {
      res
        .status(400)
        .json({ error: { code: "INVALID_INPUT", message: "ステータスの形式が不正です" } });
      return;
    }
    data.status = status === "" ? null : status;
  }

  if (avatarUrl !== undefined) {
    if (avatarUrl !== null && avatarUrl !== "" && !isValidAvatarUrl(avatarUrl)) {
      res
        .status(400)
        .json({ error: { code: "INVALID_INPUT", message: "アバターURLの形式が不正です" } });
      return;
    }
    data.avatarUrl = avatarUrl === "" ? null : avatarUrl;
  }

  const user = await prisma.user.update({ where: { id: req.user!.id }, data });
  res.status(200).json({ user: serializeUser(user) });
});

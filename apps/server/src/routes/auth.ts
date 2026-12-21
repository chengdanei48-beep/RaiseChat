import bcrypt from "bcrypt";
import { Router } from "express";
import { prisma } from "../lib/prisma.js";
import { signAuthToken } from "../lib/jwt.js";
import { isValidPassword, isValidUsername } from "../lib/validation.js";
import { authenticate } from "../middleware/auth.js";

const BCRYPT_SALT_ROUNDS = 10;

export const authRouter = Router();

function toUserResponse(user: { id: string; username: string; displayName: string }) {
  return { id: user.id, username: user.username, displayName: user.displayName };
}

authRouter.post("/register", async (req, res) => {
  const { username, password } = req.body ?? {};

  if (!isValidUsername(username) || !isValidPassword(password)) {
    res.status(400).json({
      error: { code: "INVALID_INPUT", message: "ユーザーIDまたはパスワードの形式が不正です" },
    });
    return;
  }

  const existing = await prisma.user.findUnique({ where: { username } });
  if (existing) {
    res.status(409).json({
      error: { code: "USERNAME_TAKEN", message: "このユーザーIDは既に使われています" },
    });
    return;
  }

  const passwordHash = await bcrypt.hash(password, BCRYPT_SALT_ROUNDS);
  const user = await prisma.user.create({
    data: { username, passwordHash, displayName: username },
  });

  res.status(201).json({ user: toUserResponse(user) });
});

authRouter.post("/login", async (req, res) => {
  const { username, password } = req.body ?? {};

  const invalidCredentials = () => {
    res.status(401).json({
      error: { code: "INVALID_CREDENTIALS", message: "ユーザーIDまたはパスワードが違います" },
    });
  };

  if (typeof username !== "string" || typeof password !== "string") {
    invalidCredentials();
    return;
  }

  const user = await prisma.user.findUnique({ where: { username } });
  if (!user) {
    invalidCredentials();
    return;
  }

  const passwordMatches = await bcrypt.compare(password, user.passwordHash);
  if (!passwordMatches) {
    invalidCredentials();
    return;
  }

  const token = signAuthToken({ id: user.id, username: user.username });
  res.status(200).json({ token, user: toUserResponse(user) });
});

authRouter.post("/logout", authenticate, (_req, res) => {
  res.status(204).send();
});

authRouter.get("/me", authenticate, async (req, res) => {
  const user = await prisma.user.findUnique({ where: { id: req.user!.id } });
  if (!user) {
    res.status(401).json({ error: { code: "UNAUTHORIZED", message: "ユーザーが見つかりません" } });
    return;
  }
  res.status(200).json({ user: toUserResponse(user) });
});

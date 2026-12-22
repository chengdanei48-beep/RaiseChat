import express from "express";
import cors from "cors";
import { authRouter } from "./routes/auth.js";
import { workspacesRouter } from "./routes/workspaces.js";
import { messagesRouter } from "./routes/messages.js";
import { usersRouter } from "./routes/users.js";
import { dmRouter } from "./routes/dm.js";
import { messageActionsRouter } from "./routes/messageActions.js";
import { invitationsRouter } from "./routes/invitations.js";
import { channelsRouter } from "./routes/channels.js";
import { attachmentsRouter } from "./routes/attachments.js";
import { searchRouter } from "./routes/search.js";

export function createApp() {
  const app = express();

  app.use(cors());
  app.use(express.json());

  app.get("/health", (_req, res) => {
    res.json({ status: "ok" });
  });

  app.use("/api/auth", authRouter);
  app.use("/api/users", usersRouter);
  app.use("/api/workspaces", workspacesRouter);
  app.use("/api/channels/:channelId/messages", messagesRouter);
  app.use("/api/channels", channelsRouter);
  app.use("/api/messages", messageActionsRouter);
  app.use("/api/dm", dmRouter);
  app.use("/api/invitations", invitationsRouter);
  app.use("/api/attachments", attachmentsRouter);
  app.use("/api/search", searchRouter);

  return app;
}

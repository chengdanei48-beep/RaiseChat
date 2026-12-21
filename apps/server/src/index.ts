import { config } from "dotenv";
import { createServer } from "node:http";
import { Server } from "socket.io";
import { createApp } from "./app.js";

config();
config({ path: ".env.local", override: true });

const port = Number(process.env.PORT ?? 4000);

const app = createApp();
const httpServer = createServer(app);
const io = new Server(httpServer, {
  cors: { origin: process.env.WEB_ORIGIN ?? "http://localhost:3000" },
});

io.on("connection", (socket) => {
  socket.on("disconnect", () => {});
});

httpServer.listen(port, () => {
  console.log(`API server listening on port ${port}`);
});

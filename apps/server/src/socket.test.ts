import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import request from "supertest";
import { Server } from "socket.io";
import { io as ioClient, type Socket as ClientSocket } from "socket.io-client";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { createApp } from "./app.js";
import { prisma } from "./lib/prisma.js";
import { setIo } from "./lib/socket.js";
import { registerSocketHandlers } from "./socket.js";

const app = createApp();
const httpServer = createServer(app);
const io = new Server(httpServer);
setIo(io);
registerSocketHandlers(io);

// isValidAttachmentUrl(lib/validation.ts)はCLOUDINARY_CLOUD_NAMEを使ってURLを検証するため、
// 実行環境の.env.localの値に依存しないよう固定値をスタブする
vi.stubEnv("CLOUDINARY_CLOUD_NAME", "demo");

const createdUsernames: string[] = [];
const createdWorkspaceIds: string[] = [];
const clients: ClientSocket[] = [];
let baseUrl: string;

function uniqueUsername() {
  const username = `test_${randomUUID().replace(/-/g, "").slice(0, 16)}`;
  createdUsernames.push(username);
  return username;
}

async function registerAndLogin() {
  const username = uniqueUsername();
  await request(app).post("/api/auth/register").send({ username, password: "password123" });
  const res = await request(app)
    .post("/api/auth/login")
    .send({ username, password: "password123" });
  return { token: res.body.token as string, userId: res.body.user.id as string };
}

async function createWorkspaceWithChannel(token: string) {
  const wsRes = await request(app)
    .post("/api/workspaces")
    .set("Authorization", `Bearer ${token}`)
    .send({ name: `ws_${randomUUID().slice(0, 8)}` });
  createdWorkspaceIds.push(wsRes.body.workspace.id);

  const chRes = await request(app)
    .post(`/api/workspaces/${wsRes.body.workspace.id}/channels`)
    .set("Authorization", `Bearer ${token}`)
    .send({ name: "general", type: "public" });

  return { channelId: chRes.body.channel.id as string };
}

function connectClient(token: string): ClientSocket {
  const client = ioClient(baseUrl, { auth: { token }, transports: ["websocket"] });
  clients.push(client);
  return client;
}

function waitForConnect(client: ClientSocket): Promise<void> {
  return new Promise((resolve, reject) => {
    client.once("connect", () => resolve());
    client.once("connect_error", (err) => reject(err));
  });
}

beforeAll(async () => {
  await new Promise<void>((resolve) => httpServer.listen(0, resolve));
  const { port } = httpServer.address() as AddressInfo;
  baseUrl = `http://localhost:${port}`;
});

afterEach(() => {
  for (const client of clients.splice(0)) {
    client.disconnect();
  }
});

afterAll(async () => {
  vi.unstubAllEnvs();
  io.close();
  await new Promise<void>((resolve) => httpServer.close(() => resolve()));
  await prisma.workspace.deleteMany({ where: { id: { in: createdWorkspaceIds } } });
  await prisma.user.deleteMany({ where: { username: { in: createdUsernames } } });
  await prisma.$disconnect();
});

describe("Socket.io認証", () => {
  it("トークンがない場合は接続を拒否される", async () => {
    const client = ioClient(baseUrl, { transports: ["websocket"] });
    clients.push(client);
    await expect(waitForConnect(client)).rejects.toBeTruthy();
  });

  it("有効なトークンで接続できる", async () => {
    const { token } = await registerAndLogin();
    const client = connectClient(token);
    await expect(waitForConnect(client)).resolves.toBeUndefined();
  });
});

describe("message:send / message:new", () => {
  it("送信したメッセージがDBに保存され、同じチャンネルの参加者に配信される", async () => {
    const { token: senderToken } = await registerAndLogin();
    const { channelId } = await createWorkspaceWithChannel(senderToken);
    const { token: receiverToken, userId: receiverUserId } = await registerAndLogin();
    await prisma.workspaceMember.create({
      data: {
        workspaceId: (await prisma.channel.findUniqueOrThrow({ where: { id: channelId } }))
          .workspaceId,
        userId: receiverUserId,
        role: "member",
      },
    });

    const sender = connectClient(senderToken);
    const receiver = connectClient(receiverToken);
    await Promise.all([waitForConnect(sender), waitForConnect(receiver)]);

    receiver.emit("channel:join", { channelId });
    sender.emit("channel:join", { channelId });
    await new Promise((resolve) => setTimeout(resolve, 50));

    const received = new Promise<{ message: { content: string } }>((resolve) => {
      receiver.once("message:new", resolve);
    });

    sender.emit("message:send", { channelId, content: "リアルタイム配信テスト" });

    const payload = await received;
    expect(payload.message.content).toBe("リアルタイム配信テスト");

    const saved = await prisma.message.findFirst({ where: { channelId, content: "リアルタイム配信テスト" } });
    expect(saved).not.toBeNull();
  });

  it("チャンネルにアクセスできない場合はerrorイベントが届く", async () => {
    const { token: ownerToken } = await registerAndLogin();
    const { channelId } = await createWorkspaceWithChannel(ownerToken);
    const { token: outsiderToken } = await registerAndLogin();

    const outsider = connectClient(outsiderToken);
    await waitForConnect(outsider);

    const errorPayload = new Promise<{ code: string }>((resolve) => {
      outsider.once("error", resolve);
    });

    outsider.emit("message:send", { channelId, content: "部外者" });

    const payload = await errorPayload;
    expect(payload.code).toBe("FORBIDDEN");
  });

  it("添付のみ(本文が空)でもメッセージを送信できる(F-015)", async () => {
    const { token } = await registerAndLogin();
    const { channelId } = await createWorkspaceWithChannel(token);
    const client = connectClient(token);
    await waitForConnect(client);
    client.emit("channel:join", { channelId });
    await new Promise((resolve) => setTimeout(resolve, 50));

    const received = new Promise<{ message: { attachments: { url: string; fileType: string }[] } }>(
      (resolve) => {
        client.once("message:new", resolve);
      },
    );

    client.emit("message:send", {
      channelId,
      content: "",
      attachment: { url: "https://res.cloudinary.com/demo/image/upload/v1/sample.png", fileType: "image" },
    });

    const payload = await received;
    expect(payload.message.attachments).toEqual([
      { url: "https://res.cloudinary.com/demo/image/upload/v1/sample.png", fileType: "image" },
    ]);
  });

  it("添付のURLが不正な場合はerrorイベントが届く", async () => {
    const { token } = await registerAndLogin();
    const { channelId } = await createWorkspaceWithChannel(token);
    const client = connectClient(token);
    await waitForConnect(client);
    client.emit("channel:join", { channelId });
    await new Promise((resolve) => setTimeout(resolve, 50));

    const errorPayload = new Promise<{ code: string }>((resolve) => {
      client.once("error", resolve);
    });

    client.emit("message:send", {
      channelId,
      content: "",
      attachment: { url: "https://evil.example.com/a.png", fileType: "image" },
    });

    const payload = await errorPayload;
    expect(payload.code).toBe("INVALID_INPUT");
  });
});

describe("thread:reply:send / thread:reply", () => {
  it("返信がDBに保存され、同じチャンネルの参加者にthread:replyで配信され、親のmessage:updateも配信される", async () => {
    const { token: senderToken } = await registerAndLogin();
    const { channelId } = await createWorkspaceWithChannel(senderToken);
    const { token: receiverToken, userId: receiverUserId } = await registerAndLogin();
    await prisma.workspaceMember.create({
      data: {
        workspaceId: (await prisma.channel.findUniqueOrThrow({ where: { id: channelId } }))
          .workspaceId,
        userId: receiverUserId,
        role: "member",
      },
    });

    const sender = connectClient(senderToken);
    const receiver = connectClient(receiverToken);
    await Promise.all([waitForConnect(sender), waitForConnect(receiver)]);

    receiver.emit("channel:join", { channelId });
    sender.emit("channel:join", { channelId });
    await new Promise((resolve) => setTimeout(resolve, 50));

    const parentCreated = new Promise<{ message: { id: string } }>((resolve) => {
      receiver.once("message:new", resolve);
    });
    sender.emit("message:send", { channelId, content: "親メッセージ" });
    const { message: parent } = await parentCreated;

    const replyReceived = new Promise<{ message: { content: string; parentMessageId: string } }>(
      (resolve) => {
        receiver.once("thread:reply", resolve);
      },
    );
    const parentUpdateReceived = new Promise<{ message: { id: string; replyCount: number } }>(
      (resolve) => {
        receiver.once("message:update", resolve);
      },
    );

    sender.emit("thread:reply:send", {
      channelId,
      parentMessageId: parent.id,
      content: "返信テスト",
    });

    const replyPayload = await replyReceived;
    expect(replyPayload.message).toMatchObject({ content: "返信テスト", parentMessageId: parent.id });

    const updatePayload = await parentUpdateReceived;
    expect(updatePayload.message).toMatchObject({ id: parent.id, replyCount: 1 });
  });

  it("返信先が存在しない場合はerrorイベントが届く", async () => {
    const { token } = await registerAndLogin();
    const { channelId } = await createWorkspaceWithChannel(token);

    const client = connectClient(token);
    await waitForConnect(client);

    const errorPayload = new Promise<{ code: string }>((resolve) => {
      client.once("error", resolve);
    });

    client.emit("thread:reply:send", {
      channelId,
      parentMessageId: randomUUID(),
      content: "返信テスト",
    });

    const payload = await errorPayload;
    expect(payload.code).toBe("NOT_FOUND");
  });
});

describe("notification:new(F-017)", () => {
  it("メッセージ投稿時、投稿者以外のメンバーに未読・メンション件数が配信される", async () => {
    const { token: senderToken } = await registerAndLogin();
    const { channelId } = await createWorkspaceWithChannel(senderToken);
    const { token: receiverToken, userId: receiverUserId } = await registerAndLogin();
    await prisma.workspaceMember.create({
      data: {
        workspaceId: (await prisma.channel.findUniqueOrThrow({ where: { id: channelId } }))
          .workspaceId,
        userId: receiverUserId,
        role: "member",
      },
    });

    const sender = connectClient(senderToken);
    const receiver = connectClient(receiverToken);
    await Promise.all([waitForConnect(sender), waitForConnect(receiver)]);

    const notified = new Promise<{ channelId: string; unreadCount: number; mentionCount: number }>(
      (resolve) => {
        receiver.once("notification:new", resolve);
      },
    );

    sender.emit("message:send", { channelId, content: "通知テスト" });

    const payload = await notified;
    expect(payload).toMatchObject({ channelId, unreadCount: 1, mentionCount: 0 });
  });

  it("投稿者自身には配信されない", async () => {
    const { token: senderToken } = await registerAndLogin();
    const { channelId } = await createWorkspaceWithChannel(senderToken);

    const sender = connectClient(senderToken);
    await waitForConnect(sender);
    sender.emit("channel:join", { channelId });
    await new Promise((resolve) => setTimeout(resolve, 50));

    let received = false;
    sender.on("notification:new", () => {
      received = true;
    });

    // message:newはcreateMessage内のnotifyChannelActivity呼び出しより後に配信されるため、
    // これを待つことで通知配信の有無を判定するタイミングでの処理完了を保証する
    // (afterAllでのワークスペース削除と、まだ完了していないメッセージ作成処理が競合しないため)
    const messageCreated = new Promise((resolve) => {
      sender.once("message:new", resolve);
    });
    sender.emit("message:send", { channelId, content: "自分のメッセージ" });
    await messageCreated;

    expect(received).toBe(false);
  });
});

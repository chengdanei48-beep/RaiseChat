// docs/roadmap.md フェーズ10: Socket.ioの同時接続数と配信遅延を簡易負荷テストする。
// 実行: node scripts/perf/socket.mjs (APIサーバーをポート4000で起動しておくこと)
import { io } from "socket.io-client";
import { setupPerfFixture } from "./setup.mjs";

const CONNECTION_COUNT = Number(process.env.PERF_SOCKET_CONNECTIONS ?? 100);

function connectClient(apiUrl, token, channelId) {
  return new Promise((resolve, reject) => {
    const socket = io(apiUrl, { auth: { token }, transports: ["websocket"] });
    const timeout = setTimeout(() => {
      socket.close();
      reject(new Error("connect timeout"));
    }, 10_000);
    socket.on("connect", () => {
      socket.emit("channel:join", { channelId });
      clearTimeout(timeout);
      resolve(socket);
    });
    socket.on("connect_error", (err) => {
      clearTimeout(timeout);
      socket.close();
      reject(err);
    });
  });
}

async function run() {
  const { apiUrl, token, channelId } = await setupPerfFixture();

  console.log(`\n## Socket.io 同時接続(${CONNECTION_COUNT}接続)`);
  const connectStart = Date.now();
  const results = await Promise.allSettled(
    Array.from({ length: CONNECTION_COUNT }, () => connectClient(apiUrl, token, channelId)),
  );
  const sockets = results.filter((r) => r.status === "fulfilled").map((r) => r.value);
  const failed = results.length - sockets.length;
  console.log(`接続成功: ${sockets.length}/${CONNECTION_COUNT}, 失敗: ${failed}`);
  console.log(`全接続+チャンネル参加にかかった時間: ${Date.now() - connectStart}ms`);

  // channel:joinがサーバー側で処理されるのを待つ
  await new Promise((resolve) => setTimeout(resolve, 1000));

  console.log(`\n## Socket.io 配信遅延(message:new、${sockets.length}接続への同時配信)`);
  const receivedAt = [];
  let sentAt = 0;
  const allReceived = new Promise((resolve) => {
    let remaining = sockets.length;
    sockets.forEach((socket) => {
      socket.once("message:new", () => {
        receivedAt.push(Date.now());
        remaining -= 1;
        if (remaining === 0) resolve();
      });
    });
  });

  sentAt = Date.now();
  const postRes = await fetch(`${apiUrl}/api/channels/${channelId}/messages`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: JSON.stringify({ content: "performance test broadcast" }),
  });
  if (!postRes.ok) throw new Error(`message post failed: ${postRes.status}`);

  await Promise.race([allReceived, new Promise((resolve) => setTimeout(resolve, 10_000))]);

  const delays = receivedAt.map((t) => t - sentAt);
  console.log(`受信完了: ${delays.length}/${sockets.length}`);
  if (delays.length > 0) {
    console.log(`配信遅延(ms) 最小: ${Math.min(...delays)}, 最大: ${Math.max(...delays)}, 平均: ${(delays.reduce((a, b) => a + b, 0) / delays.length).toFixed(1)}`);
  }

  sockets.forEach((s) => s.disconnect());
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});

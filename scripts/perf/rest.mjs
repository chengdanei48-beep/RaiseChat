// docs/roadmap.md フェーズ10: REST APIの応答時間を簡易負荷テストする。
// 実行: node scripts/perf/rest.mjs (APIサーバーをポート4000で起動しておくこと)
import autocannon from "autocannon";
import { setupPerfFixture } from "./setup.mjs";

function printResult(title, result) {
  console.log(`\n## ${title}`);
  console.log(`リクエスト数: ${result.requests.total}, 2xx以外: ${result.non2xx}, エラー: ${result.errors}`);
  console.log(
    `レイテンシ(ms) 平均: ${result.latency.average}, p50: ${result.latency.p50}, p99: ${result.latency.p99}, 最大: ${result.latency.max}`,
  );
  console.log(`スループット(req/sec) 平均: ${result.requests.average}`);
}

async function run() {
  const { apiUrl, token, channelId } = await setupPerfFixture();
  const headers = { authorization: `Bearer ${token}` };

  const getMessages = await autocannon({
    url: `${apiUrl}/api/channels/${channelId}/messages`,
    headers,
    connections: 10,
    duration: 10,
  });
  printResult("GET /api/channels/:channelId/messages(メッセージ履歴取得)", getMessages);

  const postMessage = await autocannon({
    url: `${apiUrl}/api/channels/${channelId}/messages`,
    method: "POST",
    headers: { ...headers, "content-type": "application/json" },
    body: JSON.stringify({ content: "performance test message" }),
    connections: 10,
    duration: 10,
  });
  printResult("POST /api/channels/:channelId/messages(メッセージ投稿)", postMessage);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});

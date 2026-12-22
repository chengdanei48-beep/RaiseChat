// docs/roadmap.md フェーズ10の性能確認(autocannon/k6)用の準備処理。
// 専用のテストユーザー・ワークスペース・チャンネルを作成し、
// 以降のREST/Socket.io負荷テストで使うtoken・channelIdを返す。
const API_URL = process.env.API_URL ?? "http://localhost:4000";

async function postJson(path, body, token) {
  const res = await fetch(`${API_URL}${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    throw new Error(`${path} failed: ${res.status} ${await res.text()}`);
  }
  return res.json();
}

export async function setupPerfFixture() {
  const suffix = Date.now();
  const username = `perf_${suffix}`;
  const password = "password123";

  await postJson("/api/auth/register", { username, password });
  const { token } = await postJson("/api/auth/login", { username, password });

  const { workspace } = await postJson("/api/workspaces", { name: `perf_ws_${suffix}` }, token);
  const { channel } = await postJson(
    `/api/workspaces/${workspace.id}/channels`,
    { name: `perf_ch_${suffix}`, type: "public" },
    token,
  );

  return { apiUrl: API_URL, token, workspaceId: workspace.id, channelId: channel.id };
}

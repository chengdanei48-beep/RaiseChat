"use client";

import { useEffect, useState } from "react";
import {
  ApiError,
  createChannel,
  createWorkspace,
  fetchChannels,
  fetchWorkspaces,
  type Channel,
  type Workspace,
} from "@/lib/api";
import ChannelChat from "./ChannelChat";

export default function WorkspaceDashboard({ token }: { token: string }) {
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [selected, setSelected] = useState<Workspace | null>(null);
  const [channels, setChannels] = useState<Channel[]>([]);
  const [selectedChannel, setSelectedChannel] = useState<Channel | null>(null);
  const [newWorkspaceName, setNewWorkspaceName] = useState("");
  const [newChannelName, setNewChannelName] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchWorkspaces(token)
      .then(setWorkspaces)
      .catch((err) => setError(err instanceof ApiError ? err.message : "読み込みに失敗しました"));
  }, [token]);

  useEffect(() => {
    if (!selected) return;
    fetchChannels(token, selected.id)
      .then(setChannels)
      .catch((err) => setError(err instanceof ApiError ? err.message : "読み込みに失敗しました"));
  }, [token, selected]);

  async function handleCreateWorkspace(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      const workspace = await createWorkspace(token, newWorkspaceName);
      setWorkspaces((prev) => [...prev, workspace]);
      setNewWorkspaceName("");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "作成に失敗しました");
    }
  }

  async function handleCreateChannel(e: React.FormEvent) {
    e.preventDefault();
    if (!selected) return;
    setError(null);
    try {
      const channel = await createChannel(token, selected.id, newChannelName);
      setChannels((prev) => [...prev, channel]);
      setNewChannelName("");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "作成に失敗しました");
    }
  }

  if (selected) {
    return (
      <section className="stack">
        <button
          onClick={() => {
            setSelected(null);
            setSelectedChannel(null);
          }}
          className="link-button"
        >
          ← ワークスペース一覧に戻る
        </button>
        <h2>{selected.name}</h2>

        <div>
          <h3 style={{ marginBottom: "0.5rem" }}>チャンネル</h3>
          <ul className="list-reset">
            {channels.map((c) => (
              <li key={c.id}>
                <button onClick={() => setSelectedChannel(c)}># {c.name}</button>
              </li>
            ))}
          </ul>
        </div>

        <form onSubmit={handleCreateChannel} className="card">
          <div className="field">
            <label htmlFor="channelName">チャンネル名</label>
            <input
              id="channelName"
              value={newChannelName}
              onChange={(e) => setNewChannelName(e.target.value)}
              required
            />
          </div>
          {error && (
            <p role="alert" className="error-text">
              {error}
            </p>
          )}
          <button type="submit">パブリックチャンネルを作成</button>
        </form>

        {selectedChannel && (
          <ChannelChat key={selectedChannel.id} token={token} channel={selectedChannel} />
        )}
      </section>
    );
  }

  return (
    <section className="stack">
      <div>
        <h2 style={{ marginBottom: "0.5rem" }}>参加中のワークスペース</h2>
        <ul className="list-reset">
          {workspaces.map((w) => (
            <li key={w.id}>
              <button onClick={() => setSelected(w)}>{w.name}</button>
            </li>
          ))}
        </ul>
      </div>

      <form onSubmit={handleCreateWorkspace} className="card">
        <div className="field">
          <label htmlFor="workspaceName">ワークスペース名</label>
          <input
            id="workspaceName"
            value={newWorkspaceName}
            onChange={(e) => setNewWorkspaceName(e.target.value)}
            required
          />
        </div>
        {error && (
          <p role="alert" className="error-text">
            {error}
          </p>
        )}
        <button type="submit">ワークスペースを作成</button>
      </form>
    </section>
  );
}

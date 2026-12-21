"use client";

import { useEffect, useState } from "react";
import {
  acceptInvitation,
  ApiError,
  createChannel,
  createWorkspace,
  deleteChannel,
  fetchChannels,
  fetchDms,
  fetchInvitations,
  fetchMembers,
  fetchWorkspaces,
  kickMember,
  sendInvitation,
  startDm,
  type Channel,
  type DmChannel,
  type Invitation,
  type Member,
  type Workspace,
} from "@/lib/api";
import ChannelChat from "./ChannelChat";

type DmWithPartner = DmChannel & { partner: NonNullable<DmChannel["partner"]> };

function hasPartner(dm: DmChannel): dm is DmWithPartner {
  return dm.partner !== null;
}

function dmToChannel(dm: DmWithPartner): Channel {
  return { id: dm.id, workspaceId: dm.workspaceId, name: dm.partner.displayName, type: "dm" };
}

export default function WorkspaceDashboard({
  token,
  currentUserId,
}: {
  token: string;
  currentUserId: string;
}) {
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [selected, setSelected] = useState<Workspace | null>(null);
  const [channels, setChannels] = useState<Channel[]>([]);
  const [dms, setDms] = useState<DmChannel[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [selectedChannel, setSelectedChannel] = useState<Channel | null>(null);
  const [newWorkspaceName, setNewWorkspaceName] = useState("");
  const [newChannelName, setNewChannelName] = useState("");
  const [newChannelType, setNewChannelType] = useState<"public" | "private">("public");
  const [newChannelMemberUsernames, setNewChannelMemberUsernames] = useState<string[]>([]);
  const [invitations, setInvitations] = useState<Invitation[]>([]);
  const [inviteUsername, setInviteUsername] = useState("");
  const [showManage, setShowManage] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchWorkspaces(token)
      .then(setWorkspaces)
      .catch((err) => setError(err instanceof ApiError ? err.message : "読み込みに失敗しました"));
    fetchInvitations(token)
      .then(setInvitations)
      .catch((err) => setError(err instanceof ApiError ? err.message : "読み込みに失敗しました"));
  }, [token]);

  useEffect(() => {
    if (!selected) return;
    fetchChannels(token, selected.id)
      .then(setChannels)
      .catch((err) => setError(err instanceof ApiError ? err.message : "読み込みに失敗しました"));
    fetchDms(token, selected.id)
      .then(setDms)
      .catch((err) => setError(err instanceof ApiError ? err.message : "読み込みに失敗しました"));
    fetchMembers(token, selected.id)
      .then(setMembers)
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
      const channel = await createChannel(token, selected.id, newChannelName, {
        type: newChannelType,
        memberUsernames: newChannelType === "private" ? newChannelMemberUsernames : undefined,
      });
      setChannels((prev) => [...prev, channel]);
      setNewChannelName("");
      setNewChannelType("public");
      setNewChannelMemberUsernames([]);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "作成に失敗しました");
    }
  }

  function toggleNewChannelMember(username: string) {
    setNewChannelMemberUsernames((prev) =>
      prev.includes(username) ? prev.filter((u) => u !== username) : [...prev, username],
    );
  }

  async function handleDeleteChannel(channel: Channel) {
    setError(null);
    try {
      await deleteChannel(token, channel.id);
      setChannels((prev) => prev.filter((c) => c.id !== channel.id));
      if (selectedChannel?.id === channel.id) setSelectedChannel(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "削除に失敗しました");
    }
  }

  async function handleKickMember(member: Member) {
    if (!selected) return;
    setError(null);
    try {
      await kickMember(token, selected.id, member.id);
      setMembers((prev) => prev.filter((m) => m.id !== member.id));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "キックに失敗しました");
    }
  }

  async function handleInvite(e: React.FormEvent) {
    e.preventDefault();
    if (!selected) return;
    setError(null);
    try {
      await sendInvitation(token, selected.id, inviteUsername);
      setInviteUsername("");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "招待に失敗しました");
    }
  }

  async function handleAcceptInvitation(invitation: Invitation) {
    setError(null);
    try {
      const workspace = await acceptInvitation(token, invitation.id);
      setWorkspaces((prev) => (prev.some((w) => w.id === workspace.id) ? prev : [...prev, workspace]));
      setInvitations((prev) => prev.filter((i) => i.id !== invitation.id));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "招待の承諾に失敗しました");
    }
  }

  async function handleStartDm(userId: string) {
    if (!selected) return;
    setError(null);
    try {
      const dm = await startDm(token, selected.id, userId);
      setDms((prev) => (prev.some((d) => d.id === dm.id) ? prev : [...prev, dm]));
      if (hasPartner(dm)) setSelectedChannel(dmToChannel(dm));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "DMの開始に失敗しました");
    }
  }

  if (selected) {
    const otherMembers = members.filter((m) => m.id !== currentUserId);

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
                <button onClick={() => setSelectedChannel(c)}>
                  {c.type === "private" ? "🔒 " : "# "}
                  {c.name}
                </button>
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
          <div className="field">
            <label htmlFor="channelType">公開範囲</label>
            <select
              id="channelType"
              value={newChannelType}
              onChange={(e) => setNewChannelType(e.target.value as "public" | "private")}
            >
              <option value="public">パブリック</option>
              <option value="private">プライベート</option>
            </select>
          </div>
          {newChannelType === "private" && otherMembers.length > 0 && (
            <fieldset className="field">
              <legend>招待するメンバー</legend>
              {otherMembers.map((m) => (
                <label key={m.id} style={{ display: "block" }}>
                  <input
                    type="checkbox"
                    checked={newChannelMemberUsernames.includes(m.username)}
                    onChange={() => toggleNewChannelMember(m.username)}
                  />
                  {m.displayName}
                </label>
              ))}
            </fieldset>
          )}
          {error && (
            <p role="alert" className="error-text">
              {error}
            </p>
          )}
          <button type="submit">
            {newChannelType === "private" ? "プライベートチャンネルを作成" : "パブリックチャンネルを作成"}
          </button>
        </form>

        <div>
          <h3 style={{ marginBottom: "0.5rem" }}>ダイレクトメッセージ</h3>
          <ul className="list-reset">
            {dms
              .filter(hasPartner)
              .map((dm) => (
                <li key={dm.id}>
                  <button onClick={() => setSelectedChannel(dmToChannel(dm))}>
                    {dm.partner.displayName}
                  </button>
                </li>
              ))}
          </ul>
        </div>

        <form onSubmit={handleInvite} className="card">
          <div className="field">
            <label htmlFor="inviteUsername">招待するユーザー名</label>
            <input
              id="inviteUsername"
              value={inviteUsername}
              onChange={(e) => setInviteUsername(e.target.value)}
              required
            />
          </div>
          <button type="submit">ワークスペースに招待</button>
        </form>

        {otherMembers.length > 0 && (
          <div>
            <h3 style={{ marginBottom: "0.5rem" }}>メンバー(DMを開始)</h3>
            <ul className="list-reset">
              {otherMembers.map((m) => (
                <li key={m.id}>
                  <button onClick={() => handleStartDm(m.id)}>{m.displayName}</button>
                </li>
              ))}
            </ul>
          </div>
        )}

        {selected.role === "owner" && (
          <div>
            <button onClick={() => setShowManage((v) => !v)} className="link-button">
              ワークスペース管理
            </button>
            {showManage && (
              <div className="card">
                <h3 style={{ marginBottom: "0.5rem" }}>メンバー</h3>
                <ul className="list-reset">
                  {members.map((m) => (
                    <li key={m.id}>
                      {m.displayName}({m.role})
                      {m.role !== "owner" && (
                        <button onClick={() => handleKickMember(m)} className="link-button">
                          キック
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
                <h3 style={{ marginBottom: "0.5rem" }}>チャンネル(削除)</h3>
                <ul className="list-reset">
                  {channels.map((c) => (
                    <li key={c.id}>
                      {c.name}
                      <button onClick={() => handleDeleteChannel(c)} className="link-button">
                        削除
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}

        {selectedChannel && (
          <ChannelChat
            key={selectedChannel.id}
            token={token}
            channel={selectedChannel}
            currentUserId={currentUserId}
          />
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

      {invitations.length > 0 && (
        <div>
          <h3 style={{ marginBottom: "0.5rem" }}>届いている招待</h3>
          <ul className="list-reset">
            {invitations.map((invitation) => (
              <li key={invitation.id}>
                {invitation.workspaceName}
                <button onClick={() => handleAcceptInvitation(invitation)}>承諾</button>
              </li>
            ))}
          </ul>
        </div>
      )}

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

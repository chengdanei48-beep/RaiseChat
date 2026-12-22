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
  fetchUnreadBadges,
  fetchWorkspaces,
  kickMember,
  markChannelRead,
  searchMessages,
  sendInvitation,
  startDm,
  type Channel,
  type ChannelBadge,
  type DmChannel,
  type Invitation,
  type Member,
  type SearchResult,
  type Workspace,
} from "@/lib/api";
import { createSocket } from "@/lib/socket";
import { getAvatarColor, getInitial } from "@/lib/avatar";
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
  const [badges, setBadges] = useState<Record<string, ChannelBadge>>({});
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<SearchResult[] | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);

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

    fetchUnreadBadges(token, selected.id)
      .then((list) => {
        setBadges(Object.fromEntries(list.map((b) => [b.channelId, b])));
      })
      .catch((err) => setError(err instanceof ApiError ? err.message : "読み込みに失敗しました"));
  }, [token, selected]);

  // 未読・メンションバッジ(F-017)をリアルタイム更新するため、ダッシュボード表示中は
  // ChannelChatとは別にソケット接続を持ち、自分宛ての個人ルームへのnotification:newを購読する
  useEffect(() => {
    if (!selected) return;
    const socket = createSocket(token);

    socket.on("notification:new", (badge: ChannelBadge) => {
      setBadges((prev) => ({ ...prev, [badge.channelId]: badge }));
    });

    return () => {
      socket.disconnect();
    };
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
      if (hasPartner(dm)) handleOpenChannel(dmToChannel(dm));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "DMの開始に失敗しました");
    }
  }

  // ワークスペース切り替え時、前のワークスペースのバッジが残らないようにクリアする
  // (チャンネルIDはUUIDのため衝突で誤表示することはないが、不要な古い状態を残さないため)
  function handleSelectWorkspace(workspace: Workspace) {
    setBadges({});
    setSelected(workspace);
  }

  // チャンネルを開いたら既読化する(F-017)。バッジは楽観的に即座0件へ更新し、
  // サーバー側の確定値はnotification:newイベント(ダッシュボードのソケット購読)で届く
  function handleOpenChannel(channel: Channel) {
    setSelectedChannel(channel);
    setBadges((prev) => ({ ...prev, [channel.id]: { channelId: channel.id, unreadCount: 0, mentionCount: 0 } }));
    markChannelRead(token, channel.id).catch((err) =>
      setError(err instanceof ApiError ? err.message : "既読化に失敗しました"),
    );
  }

  function renderBadge(channelId: string) {
    const badge = badges[channelId];
    if (!badge || (badge.unreadCount === 0 && badge.mentionCount === 0)) return null;
    return (
      <span className="badge" title={`未読${badge.unreadCount}件・メンション${badge.mentionCount}件`}>
        {badge.mentionCount > 0 ? badge.mentionCount : badge.unreadCount}
      </span>
    );
  }

  async function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    if (!selected) return;
    setSearchError(null);
    try {
      const results = await searchMessages(token, selected.id, searchQuery);
      setSearchResults(results);
    } catch (err) {
      setSearchError(err instanceof ApiError ? err.message : "検索に失敗しました");
    }
  }

  function handleOpenSearchResult(result: SearchResult) {
    if (!selected) return;
    // DMチャンネルはchannels.nameを持たない(常にnull)ため、検索結果の表示名には
    // 既に取得済みのdms一覧から相手の表示名を補う(dmToChannelと同じ組み立て方)
    const dm = dms.find((d) => d.id === result.channel.id);
    const channel: Channel =
      dm && hasPartner(dm)
        ? dmToChannel(dm)
        : {
            id: result.channel.id,
            workspaceId: selected.id,
            name: result.channel.name ?? "",
            type: result.channel.type,
          };
    handleOpenChannel(channel);
    setSearchResults(null);
    setSearchQuery("");
  }

  if (selected) {
    const otherMembers = members.filter((m) => m.id !== currentUserId);

    return (
      <div className="app-layout">
        <nav className="sidebar" aria-label="ワークスペースの内容">
          <div>
            <button
              onClick={() => {
                setSelected(null);
                setSelectedChannel(null);
              }}
              className="link-button"
            >
              ← ワークスペース一覧に戻る
            </button>
            <h2 style={{ fontSize: "1.1rem" }}>{selected.name}</h2>
          </div>

          <form onSubmit={handleSearch} className="card">
            <div className="field">
              <label htmlFor="searchQuery">検索キーワード</label>
              <input
                id="searchQuery"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                required
              />
            </div>
            {searchError && (
              <p role="alert" className="error-text">
                {searchError}
              </p>
            )}
            <button type="submit">検索</button>
            {searchResults && (
              <div>
                {searchResults.length === 0 ? (
                  <p>一致するメッセージが見つかりませんでした</p>
                ) : (
                  <ul className="list-reset">
                    {searchResults.map((r) => (
                      <li key={r.message.id}>
                        <button onClick={() => handleOpenSearchResult(r)} className="link-button">
                          [{r.channel.name ?? "DM"}] {r.message.displayName}: {r.message.content}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </form>

          <div>
            <span className="sidebar-section-label">チャンネル</span>
            <ul className="list-reset">
              {channels.map((c) => (
                <li
                  key={c.id}
                  className={selectedChannel?.id === c.id ? "nav-item active" : "nav-item"}
                >
                  <button onClick={() => handleOpenChannel(c)}>
                    {c.type === "private" ? "🔒 " : "# "}
                    {c.name}
                  </button>
                  {renderBadge(c.id)}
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
            <span className="sidebar-section-label">ダイレクトメッセージ</span>
            <ul className="list-reset">
              {dms
                .filter(hasPartner)
                .map((dm) => {
                  const { bg, fg } = getAvatarColor(dm.partner.displayName);
                  return (
                    <li
                      key={dm.id}
                      className={selectedChannel?.id === dm.id ? "nav-item active" : "nav-item"}
                    >
                      <button onClick={() => handleOpenChannel(dmToChannel(dm))}>
                        <span className="nav-avatar" aria-hidden="true" style={{ background: bg, color: fg }}>
                          {getInitial(dm.partner.displayName)}
                        </span>
                        {dm.partner.displayName}
                      </button>
                      {renderBadge(dm.id)}
                    </li>
                  );
                })}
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
              <span className="sidebar-section-label">メンバー(DMを開始)</span>
              <ul className="list-reset">
                {otherMembers.map((m) => {
                  const { bg, fg } = getAvatarColor(m.displayName);
                  return (
                    <li key={m.id} className="nav-item">
                      <button onClick={() => handleStartDm(m.id)}>
                        <span className="nav-avatar" aria-hidden="true" style={{ background: bg, color: fg }}>
                          {getInitial(m.displayName)}
                        </span>
                        {m.displayName}
                      </button>
                    </li>
                  );
                })}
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
        </nav>

        <div className="chat-pane">
          {selectedChannel ? (
            <ChannelChat
              key={selectedChannel.id}
              token={token}
              channel={selectedChannel}
              currentUserId={currentUserId}
            />
          ) : (
            <p className="chat-pane-empty">チャンネルまたはDMを選択してください</p>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="app-body-centered">
      <section className="stack">
        <div>
          <h2 style={{ marginBottom: "0.5rem" }}>参加中のワークスペース</h2>
          <ul className="list-reset">
            {workspaces.map((w) => (
              <li key={w.id}>
                <button onClick={() => handleSelectWorkspace(w)}>{w.name}</button>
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
    </div>
  );
}

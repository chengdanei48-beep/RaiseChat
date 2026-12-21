"use client";

import { useEffect, useRef, useState } from "react";
import type { Socket } from "socket.io-client";
import {
  ApiError,
  deleteMessage,
  editMessage,
  fetchMessages,
  toggleReaction,
  type Channel,
  type Message,
  type Reaction,
} from "@/lib/api";
import { createSocket } from "@/lib/socket";

const REACTION_EMOJIS = ["👍", "❤️", "😂", "🎉"];

function mergeMessages(base: Message[], incoming: Message[]): Message[] {
  const byId = new Map(base.map((m) => [m.id, m]));
  for (const m of incoming) byId.set(m.id, m);
  return Array.from(byId.values()).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

function MessageItem({
  message,
  token,
  currentUserId,
  onUpdated,
  onReacted,
  onError,
}: {
  message: Message;
  token: string;
  currentUserId: string;
  onUpdated: (message: Message) => void;
  onReacted: (messageId: string, reactions: Reaction[]) => void;
  onError: (message: string) => void;
}) {
  const [isEditing, setIsEditing] = useState(false);
  const [draft, setDraft] = useState(message.content);
  const isOwn = message.userId === currentUserId;

  function handleErr(err: unknown, fallback: string) {
    onError(err instanceof ApiError ? err.message : fallback);
  }

  async function handleEditSubmit(e: React.FormEvent) {
    e.preventDefault();
    const content = draft.trim();
    if (!content) return;
    try {
      const updated = await editMessage(token, message.id, content);
      onUpdated(updated);
      setIsEditing(false);
    } catch (err) {
      handleErr(err, "編集に失敗しました");
    }
  }

  async function handleDelete() {
    try {
      const updated = await deleteMessage(token, message.id);
      onUpdated(updated);
    } catch (err) {
      handleErr(err, "削除に失敗しました");
    }
  }

  async function handleReact(emoji: string) {
    try {
      const reactions = await toggleReaction(token, message.id, emoji);
      onReacted(message.id, reactions);
    } catch (err) {
      handleErr(err, "リアクションに失敗しました");
    }
  }

  if (message.isDeleted) {
    return (
      <li>
        <strong>{message.displayName}</strong> <em>このメッセージは削除されました</em>
      </li>
    );
  }

  return (
    <li>
      <strong>{message.displayName}</strong>{" "}
      {isEditing ? (
        <form onSubmit={handleEditSubmit} style={{ display: "inline" }}>
          <input
            aria-label="メッセージを編集"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
          />
          <button type="submit">保存</button>
          <button type="button" onClick={() => setIsEditing(false)}>
            キャンセル
          </button>
        </form>
      ) : (
        <>
          <span>{message.content}</span>
          {message.isEdited && <em> (編集済み)</em>}
        </>
      )}
      {isOwn && !isEditing && (
        <>
          {" "}
          <button
            onClick={() => {
              setDraft(message.content);
              setIsEditing(true);
            }}
          >
            編集
          </button>
          <button onClick={handleDelete}>削除</button>
        </>
      )}
      <div>
        {REACTION_EMOJIS.map((emoji) => {
          const reaction = message.reactions.find((r) => r.emoji === emoji);
          const count = reaction?.userIds.length ?? 0;
          const reactedByMe = reaction?.userIds.includes(currentUserId) ?? false;
          return (
            <button
              key={emoji}
              onClick={() => handleReact(emoji)}
              aria-pressed={reactedByMe}
              style={{ fontWeight: reactedByMe ? "bold" : "normal" }}
            >
              {emoji} {count > 0 ? count : ""}
            </button>
          );
        })}
      </div>
    </li>
  );
}

export default function ChannelChat({
  token,
  channel,
  currentUserId,
}: {
  token: string;
  channel: Channel;
  currentUserId: string;
}) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [error, setError] = useState<string | null>(null);
  const socketRef = useRef<Socket | null>(null);
  const pendingContentRef = useRef<string | null>(null);

  useEffect(() => {
    const socket = createSocket(token);
    socketRef.current = socket;

    // 初回接続時だけでなく再接続時にも、取りこぼした可能性のあるメッセージを
    // 取り直してマージする(F-004の代替フロー: 再接続時の未取得分取得)
    socket.on("connect", () => {
      socket.emit("channel:join", { channelId: channel.id });
      fetchMessages(token, channel.id)
        .then((history) => setMessages((prev) => mergeMessages(prev, history)))
        .catch((err) => setError(err instanceof ApiError ? err.message : "読み込みに失敗しました"));
    });

    socket.on("message:new", ({ message }: { message: Message }) => {
      if (message.channelId !== channel.id) return;
      setMessages((prev) => mergeMessages(prev, [message]));
    });

    socket.on("message:update", ({ message }: { message: Message }) => {
      if (message.channelId !== channel.id) return;
      setMessages((prev) => mergeMessages(prev, [message]));
    });

    socket.on("reaction:add", ({ messageId, reactions }: { messageId: string; reactions: Reaction[] }) => {
      setMessages((prev) => prev.map((m) => (m.id === messageId ? { ...m, reactions } : m)));
    });

    socket.on("error", (payload: { message: string }) => {
      setError(payload.message);
      if (pendingContentRef.current !== null) {
        setInput(pendingContentRef.current);
        pendingContentRef.current = null;
      }
    });

    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, [token, channel.id]);

  function handleSend(e: React.FormEvent) {
    e.preventDefault();
    const content = input.trim();
    if (!content) return;
    pendingContentRef.current = content;
    socketRef.current?.emit("message:send", { channelId: channel.id, content });
    setInput("");
  }

  function handleUpdated(message: Message) {
    setMessages((prev) => mergeMessages(prev, [message]));
  }

  function handleReacted(messageId: string, reactions: Reaction[]) {
    setMessages((prev) => prev.map((m) => (m.id === messageId ? { ...m, reactions } : m)));
  }

  return (
    <section className="stack">
      <h3 style={{ marginBottom: "0.5rem" }}># {channel.name}</h3>

      <ul className="list-reset" aria-label="投稿一覧">
        {messages.map((m) => (
          <MessageItem
            key={m.id}
            message={m}
            token={token}
            currentUserId={currentUserId}
            onUpdated={handleUpdated}
            onReacted={handleReacted}
            onError={setError}
          />
        ))}
      </ul>

      <form onSubmit={handleSend} className="card">
        <div className="field">
          <label htmlFor="messageContent">メッセージ</label>
          <input
            id="messageContent"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            required
          />
        </div>
        {error && (
          <p role="alert" className="error-text">
            {error}
          </p>
        )}
        <button type="submit">送信</button>
      </form>
    </section>
  );
}

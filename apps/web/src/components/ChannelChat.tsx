"use client";

import { useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import type { Socket } from "socket.io-client";
import {
  ApiError,
  deleteMessage,
  editMessage,
  fetchMessages,
  fetchReplies,
  sendMessage,
  sendReply,
  toggleReaction,
  type Channel,
  type Message,
  type Reaction,
} from "@/lib/api";
import { createSocket } from "@/lib/socket";

const REACTION_EMOJIS = ["👍", "❤️", "😂", "🎉"];

// インラインの投稿一覧内で段落タグによる余計な改行が入らないよう、
// react-markdownの既定の<p>をspanに差し替える(太字・箇条書き・コードブロック等はそのまま)
const MARKDOWN_COMPONENTS = { p: "span" } as const;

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
  onOpenThread,
}: {
  message: Message;
  token: string;
  currentUserId: string;
  onUpdated: (message: Message) => void;
  onReacted: (messageId: string, reactions: Reaction[]) => void;
  onError: (message: string) => void;
  onOpenThread?: (message: Message) => void;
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
          <ReactMarkdown components={MARKDOWN_COMPONENTS}>{message.content}</ReactMarkdown>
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
      {onOpenThread && (
        <div>
          <button onClick={() => onOpenThread(message)}>スレッドで返信</button>
          {message.replyCount > 0 && <span> 返信{message.replyCount}件</span>}
        </div>
      )}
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
  const [threadParentMessage, setThreadParentMessage] = useState<Message | null>(null);
  const [threadReplies, setThreadReplies] = useState<Message[]>([]);
  const [threadInput, setThreadInput] = useState("");
  const socketRef = useRef<Socket | null>(null);
  const pendingContentRef = useRef<string | null>(null);
  const threadPendingContentRef = useRef<string | null>(null);
  const latestCreatedAtRef = useRef<string | null>(null);
  const threadParentIdRef = useRef<string | null>(null);

  useEffect(() => {
    threadParentIdRef.current = threadParentMessage?.id ?? null;
  }, [threadParentMessage]);

  function mergeIntoMessages(incoming: Message[]) {
    setMessages((prev) => {
      const next = mergeMessages(prev, incoming);
      latestCreatedAtRef.current = next.length > 0 ? next[next.length - 1].createdAt : null;
      return next;
    });
  }

  useEffect(() => {
    const socket = createSocket(token);
    socketRef.current = socket;

    // 初回接続時は最新limit件を取得する。再接続時は、直近の表示分(編集・削除・
    // リアクションの反映漏れがないよう最新limit件を再取得)に加えて、クライアントが
    // 保持する最新メッセージ以降(after)も取得し、limit件を超えて取りこぼした新着分も補う
    // (F-004の代替フロー: 再接続時の未取得分取得)
    socket.on("connect", () => {
      socket.emit("channel:join", { channelId: channel.id });
      const after = latestCreatedAtRef.current ?? undefined;
      Promise.all([fetchMessages(token, channel.id), after ? fetchMessages(token, channel.id, { after }) : []])
        .then(([latest, afterLatest]) => mergeIntoMessages([...latest, ...afterLatest]))
        .catch((err) => setError(err instanceof ApiError ? err.message : "読み込みに失敗しました"));
    });

    socket.on("message:new", ({ message }: { message: Message }) => {
      if (message.channelId !== channel.id) return;
      mergeIntoMessages([message]);
    });

    socket.on("message:update", ({ message }: { message: Message }) => {
      if (message.channelId !== channel.id) return;

      // スレッド返信の編集・削除は、開いているスレッドパネルの返信一覧のみを更新する
      // (チャンネル本体の一覧には返信を含めないため)
      if (message.parentMessageId) {
        if (message.parentMessageId === threadParentIdRef.current) {
          setThreadReplies((prev) => mergeMessages(prev, [message]));
        }
        return;
      }

      mergeIntoMessages([message]);
      if (message.id === threadParentIdRef.current) {
        setThreadParentMessage(message);
      }
    });

    socket.on("thread:reply", ({ message }: { message: Message }) => {
      if (message.channelId !== channel.id) return;
      if (message.parentMessageId === threadParentIdRef.current) {
        setThreadReplies((prev) => mergeMessages(prev, [message]));
      }
    });

    socket.on("reaction:add", ({ messageId, reactions }: { messageId: string; reactions: Reaction[] }) => {
      setMessages((prev) => prev.map((m) => (m.id === messageId ? { ...m, reactions } : m)));
      setThreadReplies((prev) => prev.map((m) => (m.id === messageId ? { ...m, reactions } : m)));
      setThreadParentMessage((prev) => (prev?.id === messageId ? { ...prev, reactions } : prev));
    });

    socket.on("error", (payload: { message: string }) => {
      setError(payload.message);
      if (pendingContentRef.current !== null) {
        setInput(pendingContentRef.current);
        pendingContentRef.current = null;
      } else if (threadPendingContentRef.current !== null) {
        setThreadInput(threadPendingContentRef.current);
        threadPendingContentRef.current = null;
      }
    });

    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, [token, channel.id]);

  async function handleSend(e: React.FormEvent) {
    e.preventDefault();
    const content = input.trim();
    if (!content) return;
    setInput("");

    // Socket.ioが未接続の場合はREST送信にフォールバックする
    // (切断中もメッセージを送信できるようにするため)
    if (!socketRef.current?.connected) {
      try {
        const message = await sendMessage(token, channel.id, content);
        mergeIntoMessages([message]);
      } catch (err) {
        setError(err instanceof ApiError ? err.message : "送信に失敗しました");
        setInput(content);
      }
      return;
    }

    pendingContentRef.current = content;
    socketRef.current.emit("message:send", { channelId: channel.id, content });
  }

  function handleUpdated(message: Message) {
    mergeIntoMessages([message]);
  }

  function handleReacted(messageId: string, reactions: Reaction[]) {
    setMessages((prev) => prev.map((m) => (m.id === messageId ? { ...m, reactions } : m)));
  }

  async function openThread(message: Message) {
    setThreadParentMessage(message);
    setThreadReplies([]);
    threadParentIdRef.current = message.id;
    try {
      const { parentMessage, replies } = await fetchReplies(token, channel.id, message.id);
      if (threadParentIdRef.current !== message.id) {
        return;
      }
      setThreadParentMessage(parentMessage);
      setThreadReplies(replies);
    } catch (err) {
      if (threadParentIdRef.current !== message.id) {
        return;
      }
      setError(err instanceof ApiError ? err.message : "スレッドの読み込みに失敗しました");
    }
  }

  function closeThread() {
    setThreadParentMessage(null);
    setThreadReplies([]);
  }

  function handleThreadParentUpdated(message: Message) {
    setThreadParentMessage(message);
    mergeIntoMessages([message]);
  }

  function handleThreadReplyUpdated(message: Message) {
    setThreadReplies((prev) => mergeMessages(prev, [message]));
  }

  function handleThreadReplyReacted(messageId: string, reactions: Reaction[]) {
    setThreadReplies((prev) => prev.map((m) => (m.id === messageId ? { ...m, reactions } : m)));
  }

  async function handleSendReply(e: React.FormEvent) {
    e.preventDefault();
    const parentId = threadParentMessage?.id;
    if (!parentId) return;
    const content = threadInput.trim();
    if (!content) return;
    setThreadInput("");

    if (!socketRef.current?.connected) {
      try {
        const message = await sendReply(token, channel.id, parentId, content);
        setThreadReplies((prev) => mergeMessages(prev, [message]));
      } catch (err) {
        setError(err instanceof ApiError ? err.message : "返信の送信に失敗しました");
        setThreadInput(content);
      }
      return;
    }

    threadPendingContentRef.current = content;
    socketRef.current.emit("thread:reply:send", {
      channelId: channel.id,
      parentMessageId: parentId,
      content,
    });
  }

  return (
    <section className="stack">
      <h3 style={{ marginBottom: "0.5rem" }}># {channel.name}</h3>

      <div className="chat-with-thread">
        <div className="stack" style={{ flex: 1 }}>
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
                onOpenThread={openThread}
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
        </div>

        {threadParentMessage && (
          <aside className="card thread-panel stack" aria-label="スレッドパネル">
            <div>
              <strong>スレッド</strong>
              <button onClick={closeThread} className="link-button" style={{ float: "right" }}>
                閉じる
              </button>
            </div>

            <ul className="list-reset">
              <MessageItem
                message={threadParentMessage}
                token={token}
                currentUserId={currentUserId}
                onUpdated={handleThreadParentUpdated}
                onReacted={handleReacted}
                onError={setError}
              />
            </ul>

            <ul className="list-reset" aria-label="スレッド返信一覧">
              {threadReplies.map((r) => (
                <MessageItem
                  key={r.id}
                  message={r}
                  token={token}
                  currentUserId={currentUserId}
                  onUpdated={handleThreadReplyUpdated}
                  onReacted={handleThreadReplyReacted}
                  onError={setError}
                />
              ))}
            </ul>

            <form onSubmit={handleSendReply} className="card">
              <div className="field">
                <label htmlFor="threadReplyContent">返信</label>
                <input
                  id="threadReplyContent"
                  value={threadInput}
                  onChange={(e) => setThreadInput(e.target.value)}
                  required
                />
              </div>
              <button type="submit">返信を送信</button>
            </form>
          </aside>
        )}
      </div>
    </section>
  );
}

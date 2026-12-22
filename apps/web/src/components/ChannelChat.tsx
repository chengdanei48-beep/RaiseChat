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
  uploadAttachment,
  type Attachment,
  type Channel,
  type Message,
  type Reaction,
} from "@/lib/api";
import { createSocket } from "@/lib/socket";
import { getAvatarColor, getInitial } from "@/lib/avatar";

const REACTION_EMOJIS = ["👍", "❤️", "😂", "🎉"];

// サーバー側(apps/server/src/routes/attachments.ts)の上限と合わせる
const MAX_ATTACHMENT_SIZE_BYTES = 10 * 1024 * 1024;

// インラインの投稿一覧内で段落タグによる余計な改行が入らないよう、
// react-markdownの既定の<p>をspanに差し替える(太字・箇条書き・コードブロック等はそのまま)
const MARKDOWN_COMPONENTS = { p: "span" } as const;

function validateAttachmentFile(file: File): string | null {
  if (!file.type.startsWith("image/") && !file.type.startsWith("video/")) {
    return "画像・動画ファイルのみ添付できます";
  }
  if (file.size > MAX_ATTACHMENT_SIZE_BYTES) {
    return "ファイルサイズは10MBまでです";
  }
  return null;
}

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

  const { bg, fg } = getAvatarColor(message.displayName);

  if (message.isDeleted) {
    return (
      <li className="message-row">
        <span className="message-avatar" aria-hidden="true" style={{ background: bg, color: fg }}>
          {getInitial(message.displayName)}
        </span>
        <div className="message-body">
          <strong>{message.displayName}</strong> <em>このメッセージは削除されました</em>
        </div>
      </li>
    );
  }

  return (
    <li className="message-row">
      <span className="message-avatar" aria-hidden="true" style={{ background: bg, color: fg }}>
        {getInitial(message.displayName)}
      </span>
      <div className="message-body">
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
        {message.attachments.map((attachment) =>
          attachment.fileType === "image" ? (
            <img
              key={attachment.url}
              src={attachment.url}
              alt="添付画像"
              className="message-attachment"
            />
          ) : (
            <video key={attachment.url} src={attachment.url} controls className="message-attachment" />
          ),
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
        <div className="reaction-row">
          {REACTION_EMOJIS.map((emoji) => {
            const reaction = message.reactions.find((r) => r.emoji === emoji);
            const count = reaction?.userIds.length ?? 0;
            const reactedByMe = reaction?.userIds.includes(currentUserId) ?? false;
            return (
              <button
                key={emoji}
                onClick={() => handleReact(emoji)}
                aria-pressed={reactedByMe}
                className="reaction-btn"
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
  const [threadParentMessage, setThreadParentMessage] = useState<Message | null>(null);
  const [threadReplies, setThreadReplies] = useState<Message[]>([]);
  const [threadInput, setThreadInput] = useState("");
  const [attachment, setAttachment] = useState<Attachment | null>(null);
  const [threadAttachment, setThreadAttachment] = useState<Attachment | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [isThreadUploading, setIsThreadUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const threadFileInputRef = useRef<HTMLInputElement | null>(null);
  const socketRef = useRef<Socket | null>(null);
  const pendingContentRef = useRef<string | null>(null);
  const threadPendingContentRef = useRef<string | null>(null);
  const pendingAttachmentRef = useRef<Attachment | null>(null);
  const threadPendingAttachmentRef = useRef<Attachment | null>(null);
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
        setAttachment(pendingAttachmentRef.current);
        pendingAttachmentRef.current = null;
      } else if (threadPendingContentRef.current !== null) {
        setThreadInput(threadPendingContentRef.current);
        threadPendingContentRef.current = null;
        setThreadAttachment(threadPendingAttachmentRef.current);
        threadPendingAttachmentRef.current = null;
      }
    });

    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, [token, channel.id]);

  // ファイル選択時点でアップロードを完了させ、送信時は既にあるURLを使うだけにする。
  // こうすることで、メッセージ送信自体が失敗しても添付(アップロード結果)が失われない
  // (送信とアップロードを1回の送信操作にまとめると、送信失敗時に再アップロードが
  // 必要になってしまうため)
  async function handleFileChange(
    file: File | null,
    setUploading: (uploading: boolean) => void,
    setResult: (attachment: Attachment | null) => void,
    inputRef: React.RefObject<HTMLInputElement | null>,
  ) {
    if (!file) {
      setResult(null);
      return;
    }
    const validationError = validateAttachmentFile(file);
    if (validationError) {
      setError(validationError);
      if (inputRef.current) inputRef.current.value = "";
      return;
    }
    setUploading(true);
    try {
      const uploaded = await uploadAttachment(token, file);
      setResult(uploaded);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "アップロードに失敗しました");
      if (inputRef.current) inputRef.current.value = "";
      setResult(null);
    } finally {
      setUploading(false);
    }
  }

  function clearAttachment(
    setResult: (attachment: Attachment | null) => void,
    inputRef: React.RefObject<HTMLInputElement | null>,
  ) {
    setResult(null);
    if (inputRef.current) inputRef.current.value = "";
  }

  async function handleSend(e: React.FormEvent) {
    e.preventDefault();
    const content = input.trim();
    if (!content && !attachment) return;

    setInput("");
    setAttachment(null);
    if (fileInputRef.current) fileInputRef.current.value = "";

    // Socket.ioが未接続の場合はREST送信にフォールバックする
    // (切断中もメッセージを送信できるようにするため)
    if (!socketRef.current?.connected) {
      try {
        const message = await sendMessage(token, channel.id, content, attachment ?? undefined);
        mergeIntoMessages([message]);
      } catch (err) {
        setError(err instanceof ApiError ? err.message : "送信に失敗しました");
        setInput(content);
        setAttachment(attachment);
      }
      return;
    }

    pendingContentRef.current = content;
    pendingAttachmentRef.current = attachment;
    socketRef.current.emit("message:send", {
      channelId: channel.id,
      content,
      attachment: attachment ?? undefined,
    });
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
    if (!content && !threadAttachment) return;

    setThreadInput("");
    setThreadAttachment(null);
    if (threadFileInputRef.current) threadFileInputRef.current.value = "";

    if (!socketRef.current?.connected) {
      try {
        const message = await sendReply(token, channel.id, parentId, content, threadAttachment ?? undefined);
        setThreadReplies((prev) => mergeMessages(prev, [message]));
      } catch (err) {
        setError(err instanceof ApiError ? err.message : "返信の送信に失敗しました");
        setThreadInput(content);
        setThreadAttachment(threadAttachment);
      }
      return;
    }

    threadPendingContentRef.current = content;
    threadPendingAttachmentRef.current = threadAttachment;
    socketRef.current.emit("thread:reply:send", {
      channelId: channel.id,
      parentMessageId: parentId,
      content,
      attachment: threadAttachment ?? undefined,
    });
  }

  return (
    <section className="stack">
      <h3 className="chat-pane-title"># {channel.name}</h3>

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

          <form onSubmit={handleSend} className="composer">
            <div className="composer-row">
              <div className="field" style={{ flex: 1 }}>
                <label htmlFor="messageContent">メッセージ</label>
                <input
                  id="messageContent"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                />
              </div>
              <button type="submit" disabled={isUploading} className="composer-send-btn">
                送信
              </button>
            </div>
            <div className="field">
              <label htmlFor="messageAttachment">ファイルを添付(画像・動画、10MBまで)</label>
              <input
                id="messageAttachment"
                type="file"
                accept="image/*,video/*"
                ref={fileInputRef}
                disabled={isUploading}
                onChange={(e) =>
                  handleFileChange(e.target.files?.[0] ?? null, setIsUploading, setAttachment, fileInputRef)
                }
              />
              {isUploading && <span> アップロード中...</span>}
              {attachment && (
                <span>
                  {" "}
                  添付済み
                  <button type="button" onClick={() => clearAttachment(setAttachment, fileInputRef)}>
                    添付を外す
                  </button>
                </span>
              )}
            </div>
            {error && (
              <p role="alert" className="error-text">
                {error}
              </p>
            )}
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

            <form onSubmit={handleSendReply} className="composer">
              <div className="composer-row">
                <div className="field" style={{ flex: 1 }}>
                  <label htmlFor="threadReplyContent">返信</label>
                  <input
                    id="threadReplyContent"
                    value={threadInput}
                    onChange={(e) => setThreadInput(e.target.value)}
                  />
                </div>
                <button type="submit" disabled={isThreadUploading} className="composer-send-btn">
                  返信を送信
                </button>
              </div>
              <div className="field">
                <label htmlFor="threadReplyAttachment">ファイルを添付(画像・動画、10MBまで)</label>
                <input
                  id="threadReplyAttachment"
                  type="file"
                  accept="image/*,video/*"
                  ref={threadFileInputRef}
                  disabled={isThreadUploading}
                  onChange={(e) =>
                    handleFileChange(
                      e.target.files?.[0] ?? null,
                      setIsThreadUploading,
                      setThreadAttachment,
                      threadFileInputRef,
                    )
                  }
                />
                {isThreadUploading && <span> アップロード中...</span>}
                {threadAttachment && (
                  <span>
                    {" "}
                    添付済み
                    <button
                      type="button"
                      onClick={() => clearAttachment(setThreadAttachment, threadFileInputRef)}
                    >
                      添付を外す
                    </button>
                  </span>
                )}
              </div>
            </form>
          </aside>
        )}
      </div>
    </section>
  );
}

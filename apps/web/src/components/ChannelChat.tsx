"use client";

import { useEffect, useRef, useState } from "react";
import type { Socket } from "socket.io-client";
import { ApiError, fetchMessages, type Channel, type Message } from "@/lib/api";
import { createSocket } from "@/lib/socket";

function mergeMessages(base: Message[], incoming: Message[]): Message[] {
  const byId = new Map(base.map((m) => [m.id, m]));
  for (const m of incoming) byId.set(m.id, m);
  return Array.from(byId.values()).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export default function ChannelChat({ token, channel }: { token: string; channel: Channel }) {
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

  return (
    <section className="stack">
      <h3 style={{ marginBottom: "0.5rem" }}># {channel.name}</h3>

      <ul className="list-reset" aria-label="投稿一覧">
        {messages.map((m) => (
          <li key={m.id}>
            <strong>{m.displayName}</strong> <span>{m.content}</span>
          </li>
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

"use client";

import { useEffect, useState } from "react";
import { ApiError, fetchMe, login, logout, register, type AuthUser } from "@/lib/api";
import WorkspaceDashboard from "./WorkspaceDashboard";

const TOKEN_STORAGE_KEY = "raisechat_token";

type Mode = "login" | "register";

export default function AuthPage() {
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [mode, setMode] = useState<Mode>("login");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isRestoring, setIsRestoring] = useState(true);

  useEffect(() => {
    async function restoreSession() {
      const stored = window.localStorage.getItem(TOKEN_STORAGE_KEY);
      if (stored) {
        try {
          const me = await fetchMe(stored);
          setToken(stored);
          setUser(me);
        } catch {
          window.localStorage.removeItem(TOKEN_STORAGE_KEY);
        }
      }
      setIsRestoring(false);
    }
    restoreSession();
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setIsLoading(true);
    try {
      if (mode === "register") {
        await register(username, password);
      }
      const result = await login(username, password);
      window.localStorage.setItem(TOKEN_STORAGE_KEY, result.token);
      setToken(result.token);
      setUser(result.user);
      setPassword("");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "予期しないエラーが発生しました");
    } finally {
      setIsLoading(false);
    }
  }

  async function handleLogout() {
    if (token) {
      await logout(token).catch(() => {});
    }
    window.localStorage.removeItem(TOKEN_STORAGE_KEY);
    setToken(null);
    setUser(null);
    setUsername("");
  }

  if (isRestoring) {
    return null;
  }

  if (user && token) {
    return (
      <main style={{ maxWidth: 480, margin: "4rem auto", padding: "0 1rem" }}>
        <h1>ようこそ、{user.displayName} さん</h1>
        <button onClick={handleLogout}>ログアウト</button>
        <WorkspaceDashboard token={token} />
      </main>
    );
  }

  return (
    <main style={{ maxWidth: 360, margin: "4rem auto", padding: "0 1rem" }}>
      <h1>RaiseChat</h1>
      <div role="tablist" style={{ display: "flex", gap: "1rem", marginBottom: "1rem" }}>
        <button
          type="button"
          role="tab"
          aria-selected={mode === "login"}
          onClick={() => setMode("login")}
        >
          ログイン
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === "register"}
          onClick={() => setMode("register")}
        >
          新規登録
        </button>
      </div>

      <form onSubmit={handleSubmit}>
        <div>
          <label htmlFor="username">ユーザーID</label>
          <input
            id="username"
            name="username"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            required
          />
        </div>
        <div>
          <label htmlFor="password">パスワード</label>
          <input
            id="password"
            name="password"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
        </div>
        {error && <p role="alert">{error}</p>}
        <button type="submit" disabled={isLoading}>
          {mode === "login" ? "ログイン" : "登録してログイン"}
        </button>
      </form>
    </main>
  );
}

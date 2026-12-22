"use client";

import { useEffect, useState } from "react";
import { ApiError, fetchMe, login, logout, register, type AuthUser } from "@/lib/api";
import WorkspaceDashboard from "./WorkspaceDashboard";
import ProfileSettings from "./ProfileSettings";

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
  const [showProfile, setShowProfile] = useState(false);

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
      <div className="app-shell">
        <header className="app-header">
          <div className="app-header-left">
            <span className="brand" style={{ marginBottom: 0 }}>
              RaiseChat
            </span>
            <h1>ようこそ、{user.displayName} さん</h1>
          </div>
          <div className="app-header-actions">
            <button onClick={() => setShowProfile((v) => !v)}>
              {showProfile ? "チャンネルに戻る" : "プロフィール設定"}
            </button>
            <button onClick={handleLogout}>ログアウト</button>
          </div>
        </header>
        {showProfile ? (
          <div className="app-body-centered">
            <ProfileSettings
              token={token}
              onUpdated={(profile) => setUser((prev) => (prev ? { ...prev, ...profile } : prev))}
            />
          </div>
        ) : (
          <WorkspaceDashboard token={token} currentUserId={user.id} />
        )}
      </div>
    );
  }

  return (
    <main className="auth-shell">
      <div className="auth-card">
        <span className="brand">RaiseChat</span>
        <div role="tablist" className="tabs">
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

        <form onSubmit={handleSubmit} className="card">
          <div className="field">
            <label htmlFor="username">ユーザーID</label>
            <input
              id="username"
              name="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              required
            />
          </div>
          <div className="field">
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
          {error && (
            <p role="alert" className="error-text">
              {error}
            </p>
          )}
          <button type="submit" disabled={isLoading}>
            {mode === "login" ? "ログイン" : "登録してログイン"}
          </button>
        </form>
      </div>
    </main>
  );
}

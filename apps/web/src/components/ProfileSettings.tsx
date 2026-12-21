"use client";

import { useEffect, useState } from "react";
import { ApiError, fetchProfile, updateProfile, type Profile } from "@/lib/api";

export default function ProfileSettings({
  token,
  onUpdated,
}: {
  token: string;
  onUpdated?: (profile: Profile) => void;
}) {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [displayName, setDisplayName] = useState("");
  const [status, setStatus] = useState("");
  const [avatarUrl, setAvatarUrl] = useState("");
  const [avatarPreviewOk, setAvatarPreviewOk] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    fetchProfile(token)
      .then((p) => {
        setProfile(p);
        setDisplayName(p.displayName);
        setStatus(p.status ?? "");
        setAvatarUrl(p.avatarUrl ?? "");
        setAvatarPreviewOk(false);
      })
      .catch((err) => setError(err instanceof ApiError ? err.message : "読み込みに失敗しました"));
  }, [token]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setIsSaving(true);
    try {
      const updated = await updateProfile(token, { displayName, status, avatarUrl });
      setProfile(updated);
      onUpdated?.(updated);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "更新に失敗しました");
    } finally {
      setIsSaving(false);
    }
  }

  if (!profile) {
    return error ? (
      <p role="alert" className="error-text">
        {error}
      </p>
    ) : null;
  }

  return (
    <section className="stack">
      <h2>プロフィール設定</h2>
      <p>現在の表示名: {profile.displayName}</p>

      <form onSubmit={handleSubmit} className="card">
        <div className="field">
          <label htmlFor="displayName">表示名</label>
          <input
            id="displayName"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            required
          />
        </div>
        <div className="field">
          <label htmlFor="status">ステータス</label>
          <input
            id="status"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            placeholder="例: 取り込み中"
          />
        </div>
        <div className="field">
          <label htmlFor="avatarUrl">アバター画像URL</label>
          <input
            id="avatarUrl"
            value={avatarUrl}
            onChange={(e) => {
              setAvatarUrl(e.target.value);
              setAvatarPreviewOk(false);
            }}
            placeholder="https://..."
          />
          {avatarUrl && (
            // eslint-disable-next-line @next/next/no-img-element -- 外部URLのプレビューのためnext/imageのドメイン許可設定は不要にする
            <img
              src={avatarUrl}
              alt="アバタープレビュー"
              className="avatar-preview"
              style={{ display: avatarPreviewOk ? "block" : "none" }}
              onLoad={() => setAvatarPreviewOk(true)}
              onError={() => setAvatarPreviewOk(false)}
            />
          )}
        </div>
        {error && (
          <p role="alert" className="error-text">
            {error}
          </p>
        )}
        <button type="submit" disabled={isSaving}>
          保存
        </button>
      </form>
    </section>
  );
}

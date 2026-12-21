const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

export interface AuthUser {
  id: string;
  username: string;
  displayName: string;
}

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

async function postJson<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(data?.error?.message ?? "リクエストに失敗しました", res.status);
  }
  return data as T;
}

export function register(username: string, password: string) {
  return postJson<{ user: AuthUser }>("/api/auth/register", { username, password });
}

export function login(username: string, password: string) {
  return postJson<{ token: string; user: AuthUser }>("/api/auth/login", {
    username,
    password,
  });
}

export async function logout(token: string): Promise<void> {
  const res = await fetch(`${API_URL}/api/auth/logout`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok && res.status !== 401) {
    throw new ApiError("ログアウトに失敗しました", res.status);
  }
}

export async function fetchMe(token: string): Promise<AuthUser> {
  const res = await fetch(`${API_URL}/api/auth/me`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(data?.error?.message ?? "取得に失敗しました", res.status);
  }
  return data.user as AuthUser;
}

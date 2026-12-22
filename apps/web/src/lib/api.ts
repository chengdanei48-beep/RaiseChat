const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

export interface AuthUser {
  id: string;
  username: string;
  displayName: string;
}

export interface Workspace {
  id: string;
  name: string;
  ownerId: string;
  role: string;
}

export interface Channel {
  id: string;
  workspaceId: string;
  name: string;
  type: string;
}

export interface Profile {
  id: string;
  username: string;
  displayName: string;
  status: string | null;
  avatarUrl: string | null;
}

export interface Member {
  id: string;
  username: string;
  displayName: string;
  status: string | null;
  avatarUrl: string | null;
  role: string;
}

export interface DmPartner {
  id: string;
  username: string;
  displayName: string;
}

export interface DmChannel {
  id: string;
  workspaceId: string;
  type: "dm";
  partner: DmPartner | null;
}

export interface Invitation {
  id: string;
  workspaceId: string;
  workspaceName: string;
  invitedBy: string;
  invitedByUsername: string;
  status: string;
  createdAt: string;
}

export interface Reaction {
  emoji: string;
  userIds: string[];
}

export interface Attachment {
  url: string;
  fileType: "image" | "video";
}

export interface Message {
  id: string;
  channelId: string;
  userId: string;
  username: string;
  displayName: string;
  content: string;
  isEdited: boolean;
  isDeleted: boolean;
  createdAt: string;
  reactions: Reaction[];
  attachments: Attachment[];
  parentMessageId: string | null;
  replyCount: number;
}

export interface ChannelBadge {
  channelId: string;
  unreadCount: number;
  mentionCount: number;
}

export interface SearchResult {
  message: Message;
  channel: { id: string; name: string | null; type: string };
}

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

async function request<T>(
  path: string,
  options: { method?: string; body?: unknown; token?: string } = {},
): Promise<T> {
  const headers: Record<string, string> = {};
  if (options.body !== undefined) headers["Content-Type"] = "application/json";
  if (options.token) headers["Authorization"] = `Bearer ${options.token}`;

  const res = await fetch(`${API_URL}${path}`, {
    method: options.method ?? "GET",
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  if (res.status === 204) return undefined as T;

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(data?.error?.message ?? "リクエストに失敗しました", res.status);
  }
  return data as T;
}

export async function uploadAttachment(token: string, file: File): Promise<Attachment> {
  const formData = new FormData();
  formData.append("file", file);

  const res = await fetch(`${API_URL}/api/attachments`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: formData,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(data?.error?.message ?? "アップロードに失敗しました", res.status);
  }
  return data.attachment as Attachment;
}

export function register(username: string, password: string) {
  return request<{ user: AuthUser }>("/api/auth/register", {
    method: "POST",
    body: { username, password },
  });
}

export function login(username: string, password: string) {
  return request<{ token: string; user: AuthUser }>("/api/auth/login", {
    method: "POST",
    body: { username, password },
  });
}

export function logout(token: string) {
  return request<void>("/api/auth/logout", { method: "POST", token });
}

export async function fetchMe(token: string): Promise<AuthUser> {
  const { user } = await request<{ user: AuthUser }>("/api/auth/me", { token });
  return user;
}

export async function fetchWorkspaces(token: string): Promise<Workspace[]> {
  const { workspaces } = await request<{ workspaces: Workspace[] }>("/api/workspaces", { token });
  return workspaces;
}

export async function createWorkspace(token: string, name: string): Promise<Workspace> {
  const { workspace } = await request<{ workspace: Omit<Workspace, "role"> }>(
    "/api/workspaces",
    { method: "POST", body: { name }, token },
  );
  return { ...workspace, role: "owner" };
}

export async function fetchChannels(token: string, workspaceId: string): Promise<Channel[]> {
  const { channels } = await request<{ channels: Channel[] }>(
    `/api/workspaces/${workspaceId}/channels`,
    { token },
  );
  return channels;
}

export async function createChannel(
  token: string,
  workspaceId: string,
  name: string,
  options: { type?: "public" | "private"; memberUsernames?: string[] } = {},
): Promise<Channel> {
  const { type = "public", memberUsernames } = options;
  const { channel } = await request<{ channel: Channel }>(
    `/api/workspaces/${workspaceId}/channels`,
    { method: "POST", body: { name, type, memberUsernames }, token },
  );
  return channel;
}

export async function deleteChannel(token: string, channelId: string): Promise<void> {
  await request(`/api/channels/${channelId}`, { method: "DELETE", token });
}

export async function kickMember(
  token: string,
  workspaceId: string,
  userId: string,
): Promise<void> {
  await request(`/api/workspaces/${workspaceId}/members/${userId}`, {
    method: "DELETE",
    token,
  });
}

export async function fetchMessages(
  token: string,
  channelId: string,
  options: { after?: string } = {},
): Promise<Message[]> {
  const query = options.after ? `?after=${encodeURIComponent(options.after)}` : "";
  const { messages } = await request<{ messages: Message[] }>(
    `/api/channels/${channelId}/messages${query}`,
    { token },
  );
  return messages;
}

export async function sendMessage(
  token: string,
  channelId: string,
  content: string,
  attachment?: Attachment,
): Promise<Message> {
  const { message } = await request<{ message: Message }>(
    `/api/channels/${channelId}/messages`,
    { method: "POST", body: { content, attachment }, token },
  );
  return message;
}

export async function fetchProfile(token: string): Promise<Profile> {
  const { user } = await request<{ user: Profile }>("/api/users/me", { token });
  return user;
}

export async function updateProfile(
  token: string,
  updates: { displayName?: string; status?: string; avatarUrl?: string },
): Promise<Profile> {
  const { user } = await request<{ user: Profile }>("/api/users/me", {
    method: "PUT",
    body: updates,
    token,
  });
  return user;
}

export async function fetchMembers(token: string, workspaceId: string): Promise<Member[]> {
  const { members } = await request<{ members: Member[] }>(
    `/api/workspaces/${workspaceId}/members`,
    { token },
  );
  return members;
}

export async function fetchDms(token: string, workspaceId: string): Promise<DmChannel[]> {
  const { channels } = await request<{ channels: DmChannel[] }>(
    `/api/dm?workspaceId=${workspaceId}`,
    { token },
  );
  return channels;
}

export async function startDm(
  token: string,
  workspaceId: string,
  userId: string,
): Promise<DmChannel> {
  const { channel } = await request<{ channel: DmChannel }>("/api/dm", {
    method: "POST",
    body: { workspaceId, userId },
    token,
  });
  return channel;
}

export async function sendInvitation(
  token: string,
  workspaceId: string,
  invitedUsername: string,
): Promise<void> {
  await request("/api/invitations", {
    method: "POST",
    body: { workspaceId, invitedUsername },
    token,
  });
}

export async function fetchInvitations(token: string): Promise<Invitation[]> {
  const { invitations } = await request<{ invitations: Invitation[] }>("/api/invitations", {
    token,
  });
  return invitations;
}

export async function acceptInvitation(token: string, invitationId: string): Promise<Workspace> {
  const { workspace } = await request<{ workspace: Workspace }>(
    `/api/invitations/${invitationId}/accept`,
    { method: "POST", token },
  );
  return workspace;
}

export async function editMessage(
  token: string,
  messageId: string,
  content: string,
): Promise<Message> {
  const { message } = await request<{ message: Message }>(`/api/messages/${messageId}`, {
    method: "PUT",
    body: { content },
    token,
  });
  return message;
}

export async function deleteMessage(token: string, messageId: string): Promise<Message> {
  const { message } = await request<{ message: Message }>(`/api/messages/${messageId}`, {
    method: "DELETE",
    token,
  });
  return message;
}

export async function fetchReplies(
  token: string,
  channelId: string,
  parentId: string,
): Promise<{ parentMessage: Message; replies: Message[] }> {
  return request<{ parentMessage: Message; replies: Message[] }>(
    `/api/channels/${channelId}/messages/${parentId}/replies`,
    { token },
  );
}

export async function sendReply(
  token: string,
  channelId: string,
  parentId: string,
  content: string,
  attachment?: Attachment,
): Promise<Message> {
  const { message } = await request<{ message: Message }>(
    `/api/channels/${channelId}/messages/${parentId}/replies`,
    { method: "POST", body: { content, attachment }, token },
  );
  return message;
}

export async function toggleReaction(
  token: string,
  messageId: string,
  emoji: string,
): Promise<Reaction[]> {
  const { reactions } = await request<{ reactions: Reaction[] }>(
    `/api/messages/${messageId}/reactions`,
    { method: "POST", body: { emoji }, token },
  );
  return reactions;
}

export async function fetchUnreadBadges(token: string, workspaceId: string): Promise<ChannelBadge[]> {
  const { badges } = await request<{ badges: ChannelBadge[] }>(
    `/api/workspaces/${workspaceId}/unread`,
    { token },
  );
  return badges;
}

export async function markChannelRead(token: string, channelId: string): Promise<void> {
  await request<{ channelId: string; lastReadAt: string }>(`/api/channels/${channelId}/read`, {
    method: "POST",
    token,
  });
}

export async function searchMessages(
  token: string,
  workspaceId: string,
  q: string,
): Promise<SearchResult[]> {
  const { results } = await request<{ results: SearchResult[] }>(
    `/api/search?workspaceId=${encodeURIComponent(workspaceId)}&q=${encodeURIComponent(q)}`,
    { token },
  );
  return results;
}

export const SOCKET_URL = API_URL;

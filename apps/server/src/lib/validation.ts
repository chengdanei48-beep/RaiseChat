const USERNAME_PATTERN = /^[a-zA-Z0-9_-]+$/;

export function isValidUsername(username: unknown): username is string {
  if (typeof username !== "string") return false;
  if (username.length < 3 || username.length > 32) return false;
  return USERNAME_PATTERN.test(username);
}

export function isValidPassword(password: unknown): password is string {
  if (typeof password !== "string") return false;
  return password.length >= 8 && password.length <= 72;
}

export function isValidDisplayName(displayName: unknown): displayName is string {
  if (typeof displayName !== "string") return false;
  return displayName.length >= 1 && displayName.length <= 50;
}

export function isValidWorkspaceName(name: unknown): name is string {
  if (typeof name !== "string") return false;
  return name.length >= 1 && name.length <= 100;
}

export function isValidChannelName(name: unknown): name is string {
  if (typeof name !== "string") return false;
  return name.length >= 1 && name.length <= 100;
}

export function isValidChannelType(type: unknown): type is "public" | "private" {
  return type === "public" || type === "private";
}

export function isValidMessageContent(content: unknown): content is string {
  if (typeof content !== "string") return false;
  const trimmed = content.trim();
  return trimmed.length >= 1 && trimmed.length <= 4000;
}

export function isValidStatus(status: unknown): status is string {
  if (typeof status !== "string") return false;
  return status.length <= 50;
}

const URL_PATTERN = /^https?:\/\/.+/;

export function isValidAvatarUrl(avatarUrl: unknown): avatarUrl is string {
  if (typeof avatarUrl !== "string") return false;
  return avatarUrl.length <= 2048 && URL_PATTERN.test(avatarUrl);
}

// アップロードされたファイルのMIMEタイプから添付種別を判定する(画像・動画のみ許可、docs/features.md F-015参照)
export function attachmentFileTypeFromMime(mimeType: string): "image" | "video" | null {
  if (mimeType.startsWith("image/")) return "image";
  if (mimeType.startsWith("video/")) return "video";
  return null;
}

// Cloudinaryのアップロードレスポンスをそのままクライアントへ返し、メッセージ送信時に
// 再度このURLを受け取る(アップロードと送信が別エンドポイントのため)。
// res.cloudinary.comは全ユーザー共有のドメインのため、ドメインだけでなく自分のcloud_name配下の
// パスであることも確認し、他人のCloudinaryアカウントの画像URLを添付として送信されることを防ぐ。
// process.env参照は(lib/cloudinary.tsのconfigureCloudinaryと同様)dotenvの読み込みが
// このモジュールの静的import完了後に行われるため、呼び出し時まで遅延させる
export function isValidAttachmentUrl(url: unknown): url is string {
  if (typeof url !== "string" || url.length > 2048) return false;
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
  if (!cloudName) return false;
  const prefix = `https://res.cloudinary.com/${cloudName}/`;
  return url.startsWith(prefix);
}

export function isValidAttachmentFileType(fileType: unknown): fileType is "image" | "video" {
  return fileType === "image" || fileType === "video";
}

// フロントエンドの固定リアクション集合(ChannelChat.tsxのREACTION_EMOJIS)と合わせる
export const ALLOWED_REACTION_EMOJIS = ["👍", "❤️", "😂", "🎉"] as const;

export function isValidEmoji(emoji: unknown): emoji is string {
  if (typeof emoji !== "string") return false;
  return (ALLOWED_REACTION_EMOJIS as readonly string[]).includes(emoji);
}

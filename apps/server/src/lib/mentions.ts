import { prisma } from "./prisma.js";
import { getChannelAccess } from "./channelAccess.js";

// 直前がusernameと同じ文字種(英数字・アンダースコア・ハイフン)でない`@`だけを
// メンションとして扱う(メールアドレスのような"foo@bar.com"のatマークを、直前の
// "foo"の一部として誤ってメンションと解釈しないため。日本語の句読点はそのまま
// 区切り文字として扱える)
const MENTION_PATTERN = /(?<![a-zA-Z0-9_-])@([a-zA-Z0-9_-]+)/g;

/**
 * メッセージ本文から`@ユーザー名`を抽出する(先頭・文中・複数・重複を考慮)。
 * 実在確認・アクセス権確認は行わない(純粋な抽出ロジックのみ)。
 */
export function extractMentionedUsernames(content: string): string[] {
  const usernames = new Set<string>();
  for (const match of content.matchAll(MENTION_PATTERN)) {
    usernames.add(match[1]);
  }
  return Array.from(usernames);
}

/**
 * 抽出したユーザー名のうち、実在し、かつそのメッセージの投稿先チャンネルに
 * アクセス権を持つユーザーについてのみ`mentions`に保存する(F-009の事前条件)。
 */
export async function saveMentionsForMessage(params: {
  messageId: string;
  channelId: string;
  content: string;
}): Promise<void> {
  const usernames = extractMentionedUsernames(params.content);
  if (usernames.length === 0) return;

  const users = await prisma.user.findMany({ where: { username: { in: usernames } } });
  if (users.length === 0) return;

  const accessResults = await Promise.all(
    users.map((user) => getChannelAccess(user.id, params.channelId)),
  );
  const accessible = users
    .filter((_, index) => accessResults[index].ok)
    .map((user) => user.id);
  if (accessible.length === 0) return;

  await prisma.mention.createMany({
    data: accessible.map((mentionedUserId) => ({
      messageId: params.messageId,
      mentionedUserId,
    })),
  });
}

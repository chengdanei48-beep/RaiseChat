import { describe, expect, it } from "vitest";
import { extractMentionedUsernames } from "./mentions.js";

describe("extractMentionedUsernames", () => {
  it("文頭のメンションを抽出する", () => {
    expect(extractMentionedUsernames("@alice こんにちは")).toEqual(["alice"]);
  });

  it("文中のメンションを抽出する", () => {
    expect(extractMentionedUsernames("こんにちは @alice さん")).toEqual(["alice"]);
  });

  it("複数のメンションを抽出する", () => {
    expect(extractMentionedUsernames("@alice と @bob によろしく")).toEqual(["alice", "bob"]);
  });

  it("同じユーザー名が複数回出てきても重複を除いて1件になる", () => {
    expect(extractMentionedUsernames("@alice さん、@alice さん")).toEqual(["alice"]);
  });

  it("メンションがない場合は空配列を返す", () => {
    expect(extractMentionedUsernames("メンションなしの本文")).toEqual([]);
  });

  it("username許可文字(英数字・アンダースコア・ハイフン)を抽出し、それ以外で区切る", () => {
    expect(extractMentionedUsernames("@taro-san、@hanako_123!")).toEqual(["taro-san", "hanako_123"]);
  });

  it("メールアドレスのatマークはメンションとして誤抽出しない", () => {
    expect(extractMentionedUsernames("連絡先はexample@test.comです")).toEqual([]);
  });

  it("句読点の直後のメンションも抽出する(日本語の文に空白がなくても)", () => {
    expect(extractMentionedUsernames("@taro-san、@hanako_123さん")).toEqual([
      "taro-san",
      "hanako_123",
    ]);
  });
});

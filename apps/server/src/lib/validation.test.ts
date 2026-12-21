import { describe, expect, it } from "vitest";
import {
  isValidAvatarUrl,
  isValidChannelName,
  isValidDisplayName,
  isValidEmoji,
  isValidMessageContent,
  isValidPassword,
  isValidStatus,
  isValidUsername,
  isValidWorkspaceName,
} from "./validation.js";

describe("isValidUsername", () => {
  it("3文字未満は無効", () => {
    expect(isValidUsername("ab")).toBe(false);
  });

  it("3文字(下限境界)は有効", () => {
    expect(isValidUsername("abc")).toBe(true);
  });

  it("32文字(上限境界)は有効", () => {
    expect(isValidUsername("a".repeat(32))).toBe(true);
  });

  it("33文字(上限+1)は無効", () => {
    expect(isValidUsername("a".repeat(33))).toBe(false);
  });

  it("英数字・アンダースコア・ハイフンのみ有効", () => {
    expect(isValidUsername("user_name-01")).toBe(true);
  });

  it("許可されない記号を含む場合は無効", () => {
    expect(isValidUsername("user name")).toBe(false);
    expect(isValidUsername("user@name")).toBe(false);
  });

  it("文字列以外は無効", () => {
    expect(isValidUsername(123)).toBe(false);
    expect(isValidUsername(undefined)).toBe(false);
  });
});

describe("isValidPassword", () => {
  it("0文字は無効", () => {
    expect(isValidPassword("")).toBe(false);
  });

  it("7文字(下限-1)は無効", () => {
    expect(isValidPassword("a".repeat(7))).toBe(false);
  });

  it("8文字(下限境界)は有効", () => {
    expect(isValidPassword("a".repeat(8))).toBe(true);
  });

  it("72文字(上限境界)は有効", () => {
    expect(isValidPassword("a".repeat(72))).toBe(true);
  });

  it("73文字(上限+1)は無効", () => {
    expect(isValidPassword("a".repeat(73))).toBe(false);
  });

  it("文字列以外は無効", () => {
    expect(isValidPassword(12345678)).toBe(false);
  });
});

describe("isValidDisplayName", () => {
  it("0文字は無効", () => {
    expect(isValidDisplayName("")).toBe(false);
  });

  it("1文字(下限境界)は有効", () => {
    expect(isValidDisplayName("a")).toBe(true);
  });

  it("50文字(上限境界)は有効", () => {
    expect(isValidDisplayName("a".repeat(50))).toBe(true);
  });

  it("51文字(上限+1)は無効", () => {
    expect(isValidDisplayName("a".repeat(51))).toBe(false);
  });
});

describe("isValidWorkspaceName", () => {
  it("0文字は無効", () => {
    expect(isValidWorkspaceName("")).toBe(false);
  });

  it("1文字(下限境界)は有効", () => {
    expect(isValidWorkspaceName("a")).toBe(true);
  });

  it("100文字(上限境界)は有効", () => {
    expect(isValidWorkspaceName("a".repeat(100))).toBe(true);
  });

  it("101文字(上限+1)は無効", () => {
    expect(isValidWorkspaceName("a".repeat(101))).toBe(false);
  });

  it("文字列以外は無効", () => {
    expect(isValidWorkspaceName(123)).toBe(false);
  });
});

describe("isValidChannelName", () => {
  it("0文字は無効", () => {
    expect(isValidChannelName("")).toBe(false);
  });

  it("1文字(下限境界)は有効", () => {
    expect(isValidChannelName("a")).toBe(true);
  });

  it("100文字(上限境界)は有効", () => {
    expect(isValidChannelName("a".repeat(100))).toBe(true);
  });

  it("101文字(上限+1)は無効", () => {
    expect(isValidChannelName("a".repeat(101))).toBe(false);
  });
});

describe("isValidMessageContent", () => {
  it("0文字は無効", () => {
    expect(isValidMessageContent("")).toBe(false);
  });

  it("空白のみは無効", () => {
    expect(isValidMessageContent("   \n\t")).toBe(false);
  });

  it("1文字(下限境界)は有効", () => {
    expect(isValidMessageContent("a")).toBe(true);
  });

  it("4000文字(上限境界)は有効", () => {
    expect(isValidMessageContent("a".repeat(4000))).toBe(true);
  });

  it("4001文字(上限+1)は無効", () => {
    expect(isValidMessageContent("a".repeat(4001))).toBe(false);
  });

  it("文字列以外は無効", () => {
    expect(isValidMessageContent(123)).toBe(false);
  });
});

describe("isValidStatus", () => {
  it("0文字(クリア)は有効", () => {
    expect(isValidStatus("")).toBe(true);
  });

  it("50文字(上限境界)は有効", () => {
    expect(isValidStatus("a".repeat(50))).toBe(true);
  });

  it("51文字(上限+1)は無効", () => {
    expect(isValidStatus("a".repeat(51))).toBe(false);
  });

  it("文字列以外は無効", () => {
    expect(isValidStatus(123)).toBe(false);
  });
});

describe("isValidAvatarUrl", () => {
  it("httpで始まるURLは有効", () => {
    expect(isValidAvatarUrl("http://example.com/a.png")).toBe(true);
  });

  it("httpsで始まるURLは有効", () => {
    expect(isValidAvatarUrl("https://example.com/a.png")).toBe(true);
  });

  it("スキームがない場合は無効", () => {
    expect(isValidAvatarUrl("example.com/a.png")).toBe(false);
  });

  it("2049文字(上限+1)は無効", () => {
    expect(isValidAvatarUrl(`https://example.com/${"a".repeat(2049)}`)).toBe(false);
  });

  it("文字列以外は無効", () => {
    expect(isValidAvatarUrl(123)).toBe(false);
  });
});

describe("isValidEmoji", () => {
  it("0文字は無効", () => {
    expect(isValidEmoji("")).toBe(false);
  });

  it("許可リストに含まれる絵文字は有効", () => {
    expect(isValidEmoji("👍")).toBe(true);
    expect(isValidEmoji("❤️")).toBe(true);
    expect(isValidEmoji("😂")).toBe(true);
    expect(isValidEmoji("🎉")).toBe(true);
  });

  it("許可リストにない絵文字は無効", () => {
    expect(isValidEmoji("🙃")).toBe(false);
  });

  it("任意の文字列は無効", () => {
    expect(isValidEmoji("a".repeat(20))).toBe(false);
  });

  it("文字列以外は無効", () => {
    expect(isValidEmoji(123)).toBe(false);
  });
});

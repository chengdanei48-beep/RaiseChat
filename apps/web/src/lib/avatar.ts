// 表示名から簡易アバター(イニシャル・背景色)を導出する。見た目のみの装飾用で、
// サーバー側のデータやAPIには依存しない。

const AVATAR_PALETTE: { bg: string; fg: string }[] = [
  { bg: "#ffd8a8", fg: "#7a3e00" },
  { bg: "#b2f2bb", fg: "#1b5e20" },
  { bg: "#a5d8ff", fg: "#0b3d66" },
  { bg: "#ffc9c9", fg: "#7a1f1f" },
  { bg: "#d0bfff", fg: "#4a2b8c" },
  { bg: "#ffec99", fg: "#6b4e00" },
  { bg: "#99e9f2", fg: "#0a4a52" },
  { bg: "#eebefa", fg: "#5c1f7a" },
];

export function getInitial(displayName: string): string {
  return displayName.trim().charAt(0) || "?";
}

export function getAvatarColor(displayName: string): { bg: string; fg: string } {
  let hash = 0;
  for (let i = 0; i < displayName.length; i++) {
    hash = (hash * 31 + displayName.charCodeAt(i)) >>> 0;
  }
  return AVATAR_PALETTE[hash % AVATAR_PALETTE.length];
}

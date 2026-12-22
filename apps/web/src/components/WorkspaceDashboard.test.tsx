import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import WorkspaceDashboard from "./WorkspaceDashboard";

vi.mock("@/lib/socket", () => ({
  createSocket: () => ({
    on: () => {},
    disconnect: () => {},
  }),
}));

const originalFetch = global.fetch;

function jsonResponse(status: number, body: unknown) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: () => Promise.resolve(body),
  };
}

describe("WorkspaceDashboard", () => {
  afterEach(() => {
    global.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("参加中のワークスペース一覧を表示する", async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse(200, { workspaces: [{ id: "w1", name: "テスト団", ownerId: "u1", role: "owner" }] }),
      )
      .mockResolvedValueOnce(jsonResponse(200, { invitations: [] }));

    render(<WorkspaceDashboard token="tok" currentUserId="u1" />);

    expect(await screen.findByRole("button", { name: "テスト団" })).toBeInTheDocument();
  });

  it("ワークスペースを新規作成すると一覧に追加される", async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(200, { workspaces: [] }))
      .mockResolvedValueOnce(jsonResponse(200, { invitations: [] }))
      .mockResolvedValueOnce(
        jsonResponse(201, { workspace: { id: "w2", name: "新団体", ownerId: "u1" } }),
      );

    const user = userEvent.setup();
    render(<WorkspaceDashboard token="tok" currentUserId="u1" />);

    await screen.findByLabelText("ワークスペース名");
    await user.type(screen.getByLabelText("ワークスペース名"), "新団体");
    await user.click(screen.getByRole("button", { name: "ワークスペースを作成" }));

    expect(await screen.findByRole("button", { name: "新団体" })).toBeInTheDocument();
  });

  it("ワークスペースを選択するとチャンネル一覧を表示する", async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse(200, { workspaces: [{ id: "w1", name: "テスト団", ownerId: "u1", role: "owner" }] }),
      )
      .mockResolvedValueOnce(jsonResponse(200, { invitations: [] }))
      .mockResolvedValueOnce(
        jsonResponse(200, { channels: [{ id: "c1", workspaceId: "w1", name: "general", type: "public" }] }),
      )
      .mockResolvedValueOnce(jsonResponse(200, { channels: [] }))
      .mockResolvedValueOnce(jsonResponse(200, { members: [] }))
      .mockResolvedValueOnce(jsonResponse(200, { badges: [] }));

    const user = userEvent.setup();
    render(<WorkspaceDashboard token="tok" currentUserId="u1" />);

    await user.click(await screen.findByRole("button", { name: "テスト団" }));

    expect(await screen.findByText("# general")).toBeInTheDocument();
  });

  it("チャンネルを新規作成すると一覧に追加される", async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse(200, { workspaces: [{ id: "w1", name: "テスト団", ownerId: "u1", role: "owner" }] }),
      )
      .mockResolvedValueOnce(jsonResponse(200, { invitations: [] }))
      .mockResolvedValueOnce(jsonResponse(200, { channels: [] }))
      .mockResolvedValueOnce(jsonResponse(200, { channels: [] }))
      .mockResolvedValueOnce(jsonResponse(200, { members: [] }))
      .mockResolvedValueOnce(jsonResponse(200, { badges: [] }))
      .mockResolvedValueOnce(
        jsonResponse(201, { channel: { id: "c2", workspaceId: "w1", name: "random", type: "public" } }),
      );

    const user = userEvent.setup();
    render(<WorkspaceDashboard token="tok" currentUserId="u1" />);

    await user.click(await screen.findByRole("button", { name: "テスト団" }));
    await screen.findByLabelText("チャンネル名");
    await user.type(screen.getByLabelText("チャンネル名"), "random");
    await user.click(screen.getByRole("button", { name: "パブリックチャンネルを作成" }));

    expect(await screen.findByText("# random")).toBeInTheDocument();
  });

  it("メンバー一覧からDMを開始すると、送信・受信欄が表示される", async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse(200, { workspaces: [{ id: "w1", name: "テスト団", ownerId: "u1", role: "owner" }] }),
      )
      .mockResolvedValueOnce(jsonResponse(200, { invitations: [] }))
      .mockResolvedValueOnce(jsonResponse(200, { channels: [] }))
      .mockResolvedValueOnce(jsonResponse(200, { channels: [] }))
      .mockResolvedValueOnce(
        jsonResponse(200, {
          members: [
            { id: "u1", username: "me", displayName: "自分", status: null, avatarUrl: null, role: "owner" },
            {
              id: "u2",
              username: "bob",
              displayName: "ボブ",
              status: null,
              avatarUrl: null,
              role: "member",
            },
          ],
        }),
      )
      .mockResolvedValueOnce(jsonResponse(200, { badges: [] }))
      .mockResolvedValueOnce(
        jsonResponse(201, {
          channel: { id: "dm1", workspaceId: "w1", type: "dm", partner: { id: "u2", username: "bob", displayName: "ボブ" } },
        }),
      )
      .mockResolvedValueOnce(jsonResponse(200, { channelId: "dm1", lastReadAt: "2026-01-01T00:00:00.000Z" }))
      .mockResolvedValueOnce(jsonResponse(200, { messages: [] }));

    const user = userEvent.setup();
    render(<WorkspaceDashboard token="tok" currentUserId="u1" />);

    await user.click(await screen.findByRole("button", { name: "テスト団" }));
    await user.click(await screen.findByRole("button", { name: "ボブ" }));

    expect(await screen.findByLabelText("メッセージ")).toBeInTheDocument();
  });

  it("ワークスペース内からユーザー名で招待を送信できる", async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse(200, { workspaces: [{ id: "w1", name: "テスト団", ownerId: "u1", role: "owner" }] }),
      )
      .mockResolvedValueOnce(jsonResponse(200, { invitations: [] }))
      .mockResolvedValueOnce(jsonResponse(200, { channels: [] }))
      .mockResolvedValueOnce(jsonResponse(200, { channels: [] }))
      .mockResolvedValueOnce(jsonResponse(200, { members: [] }))
      .mockResolvedValueOnce(jsonResponse(200, { badges: [] }))
      .mockResolvedValueOnce(
        jsonResponse(201, {
          invitation: {
            id: "inv1",
            workspaceId: "w1",
            invitedBy: "u1",
            invitedUsername: "carol",
            status: "pending",
            createdAt: "2026-01-01T00:00:00.000Z",
          },
        }),
      );

    const user = userEvent.setup();
    render(<WorkspaceDashboard token="tok" currentUserId="u1" />);

    await user.click(await screen.findByRole("button", { name: "テスト団" }));
    await screen.findByLabelText("招待するユーザー名");
    await user.type(screen.getByLabelText("招待するユーザー名"), "carol");
    await user.click(screen.getByRole("button", { name: "ワークスペースに招待" }));

    expect(screen.getByLabelText("招待するユーザー名")).toHaveValue("");
  });

  it("届いている招待を承諾するとワークスペース一覧に追加される", async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(200, { workspaces: [] }))
      .mockResolvedValueOnce(
        jsonResponse(200, {
          invitations: [
            {
              id: "inv1",
              workspaceId: "w2",
              workspaceName: "招待された団体",
              invitedBy: "u9",
              invitedByUsername: "owner9",
              status: "pending",
              createdAt: "2026-01-01T00:00:00.000Z",
            },
          ],
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse(200, { workspace: { id: "w2", name: "招待された団体", ownerId: "u9", role: "member" } }),
      );

    const user = userEvent.setup();
    render(<WorkspaceDashboard token="tok" currentUserId="u1" />);

    await screen.findByText("招待された団体");
    await user.click(screen.getByRole("button", { name: "承諾" }));

    expect(await screen.findByRole("button", { name: "招待された団体" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "承諾" })).not.toBeInTheDocument();
  });

  it("プライベートチャンネルを作成すると、選択したメンバーのusernameが送信される", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse(200, { workspaces: [{ id: "w1", name: "テスト団", ownerId: "u1", role: "owner" }] }),
      )
      .mockResolvedValueOnce(jsonResponse(200, { invitations: [] }))
      .mockResolvedValueOnce(jsonResponse(200, { channels: [] }))
      .mockResolvedValueOnce(jsonResponse(200, { channels: [] }))
      .mockResolvedValueOnce(
        jsonResponse(200, {
          members: [
            { id: "u1", username: "me", displayName: "自分", status: null, avatarUrl: null, role: "owner" },
            {
              id: "u2",
              username: "bob",
              displayName: "ボブ",
              status: null,
              avatarUrl: null,
              role: "member",
            },
          ],
        }),
      )
      .mockResolvedValueOnce(jsonResponse(200, { badges: [] }))
      .mockResolvedValueOnce(
        jsonResponse(201, { channel: { id: "c3", workspaceId: "w1", name: "secret", type: "private" } }),
      );
    global.fetch = fetchMock;

    const user = userEvent.setup();
    render(<WorkspaceDashboard token="tok" currentUserId="u1" />);

    await user.click(await screen.findByRole("button", { name: "テスト団" }));
    await screen.findByLabelText("チャンネル名");
    await user.type(screen.getByLabelText("チャンネル名"), "secret");
    await user.selectOptions(screen.getByLabelText("公開範囲"), "private");
    await user.click(await screen.findByRole("checkbox", { name: "ボブ" }));
    await user.click(screen.getByRole("button", { name: "プライベートチャンネルを作成" }));

    expect(await screen.findByText("🔒 secret")).toBeInTheDocument();
    const lastCall = fetchMock.mock.calls.at(-1)!;
    const body = JSON.parse(lastCall[1].body);
    expect(body).toEqual({ name: "secret", type: "private", memberUsernames: ["bob"] });
  });

  it("オーナーはワークスペース管理パネルからメンバーをキックできる", async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse(200, { workspaces: [{ id: "w1", name: "テスト団", ownerId: "u1", role: "owner" }] }),
      )
      .mockResolvedValueOnce(jsonResponse(200, { invitations: [] }))
      .mockResolvedValueOnce(jsonResponse(200, { channels: [] }))
      .mockResolvedValueOnce(jsonResponse(200, { channels: [] }))
      .mockResolvedValueOnce(
        jsonResponse(200, {
          members: [
            { id: "u1", username: "me", displayName: "自分", status: null, avatarUrl: null, role: "owner" },
            {
              id: "u2",
              username: "bob",
              displayName: "ボブ",
              status: null,
              avatarUrl: null,
              role: "member",
            },
          ],
        }),
      )
      .mockResolvedValueOnce(jsonResponse(200, { badges: [] }))
      .mockResolvedValueOnce(jsonResponse(200, { workspaceId: "w1", userId: "u2" }));

    const user = userEvent.setup();
    render(<WorkspaceDashboard token="tok" currentUserId="u1" />);

    await user.click(await screen.findByRole("button", { name: "テスト団" }));
    await user.click(await screen.findByRole("button", { name: "ワークスペース管理" }));
    await user.click(await screen.findByRole("button", { name: "キック" }));

    expect(screen.queryByText("ボブ(member)")).not.toBeInTheDocument();
  });

  it("オーナーはワークスペース管理パネルからチャンネルを削除できる", async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse(200, { workspaces: [{ id: "w1", name: "テスト団", ownerId: "u1", role: "owner" }] }),
      )
      .mockResolvedValueOnce(jsonResponse(200, { invitations: [] }))
      .mockResolvedValueOnce(
        jsonResponse(200, { channels: [{ id: "c1", workspaceId: "w1", name: "general", type: "public" }] }),
      )
      .mockResolvedValueOnce(jsonResponse(200, { channels: [] }))
      .mockResolvedValueOnce(jsonResponse(200, { members: [] }))
      .mockResolvedValueOnce(jsonResponse(200, { badges: [] }))
      .mockResolvedValueOnce(jsonResponse(200, { channel: { id: "c1" } }));

    const user = userEvent.setup();
    render(<WorkspaceDashboard token="tok" currentUserId="u1" />);

    await user.click(await screen.findByRole("button", { name: "テスト団" }));
    await screen.findByText("# general");
    await user.click(await screen.findByRole("button", { name: "ワークスペース管理" }));
    await user.click(screen.getByRole("button", { name: "削除" }));

    expect(screen.queryByText("# general")).not.toBeInTheDocument();
  });

  it("未読バッジを表示し、チャンネルを開くと既読化APIを呼び出してバッジが消える(F-017)", async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse(200, { workspaces: [{ id: "w1", name: "テスト団", ownerId: "u1", role: "owner" }] }),
      )
      .mockResolvedValueOnce(jsonResponse(200, { invitations: [] }))
      .mockResolvedValueOnce(
        jsonResponse(200, { channels: [{ id: "c1", workspaceId: "w1", name: "general", type: "public" }] }),
      )
      .mockResolvedValueOnce(jsonResponse(200, { channels: [] }))
      .mockResolvedValueOnce(jsonResponse(200, { members: [] }))
      .mockResolvedValueOnce(
        jsonResponse(200, { badges: [{ channelId: "c1", unreadCount: 3, mentionCount: 0 }] }),
      )
      .mockResolvedValueOnce(jsonResponse(200, { channelId: "c1", lastReadAt: "2026-01-01T00:00:00.000Z" }))
      .mockResolvedValueOnce(jsonResponse(200, { messages: [] }));

    const user = userEvent.setup();
    render(<WorkspaceDashboard token="tok" currentUserId="u1" />);

    await user.click(await screen.findByRole("button", { name: "テスト団" }));
    expect(await screen.findByText("3")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /general/ }));

    expect(screen.queryByText("3")).not.toBeInTheDocument();
  });

  it("メッセージ検索を実行すると結果を表示し、クリックするとそのチャンネルを開く", async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse(200, { workspaces: [{ id: "w1", name: "テスト団", ownerId: "u1", role: "owner" }] }),
      )
      .mockResolvedValueOnce(jsonResponse(200, { invitations: [] }))
      .mockResolvedValueOnce(jsonResponse(200, { channels: [] }))
      .mockResolvedValueOnce(jsonResponse(200, { channels: [] }))
      .mockResolvedValueOnce(jsonResponse(200, { members: [] }))
      .mockResolvedValueOnce(jsonResponse(200, { badges: [] }))
      .mockResolvedValueOnce(
        jsonResponse(200, {
          results: [
            {
              message: {
                id: "m1",
                channelId: "c1",
                userId: "u2",
                username: "bob",
                displayName: "ボブ",
                content: "検索対象のメッセージ",
                isEdited: false,
                isDeleted: false,
                createdAt: "2026-01-01T00:00:00.000Z",
                reactions: [],
                attachments: [],
                parentMessageId: null,
                replyCount: 0,
              },
              channel: { id: "c1", name: "general", type: "public" },
            },
          ],
        }),
      )
      .mockResolvedValueOnce(jsonResponse(200, { channelId: "c1", lastReadAt: "2026-01-01T00:00:00.000Z" }))
      .mockResolvedValueOnce(jsonResponse(200, { messages: [] }));

    const user = userEvent.setup();
    render(<WorkspaceDashboard token="tok" currentUserId="u1" />);

    await user.click(await screen.findByRole("button", { name: "テスト団" }));
    await screen.findByLabelText("検索キーワード");
    await user.type(screen.getByLabelText("検索キーワード"), "検索対象");
    await user.click(screen.getByRole("button", { name: "検索" }));

    const result = await screen.findByText(/検索対象のメッセージ/);
    await user.click(result);

    expect(await screen.findByLabelText("メッセージ")).toBeInTheDocument();
  });

  it("DMの検索結果を開くと、channels.nameがnullでも相手の表示名でチャンネルが開く", async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse(200, { workspaces: [{ id: "w1", name: "テスト団", ownerId: "u1", role: "owner" }] }),
      )
      .mockResolvedValueOnce(jsonResponse(200, { invitations: [] }))
      .mockResolvedValueOnce(jsonResponse(200, { channels: [] }))
      .mockResolvedValueOnce(
        jsonResponse(200, {
          channels: [
            { id: "dm1", workspaceId: "w1", type: "dm", partner: { id: "u2", username: "bob", displayName: "ボブ" } },
          ],
        }),
      )
      .mockResolvedValueOnce(jsonResponse(200, { members: [] }))
      .mockResolvedValueOnce(jsonResponse(200, { badges: [] }))
      .mockResolvedValueOnce(
        jsonResponse(200, {
          results: [
            {
              message: {
                id: "m1",
                channelId: "dm1",
                userId: "u2",
                username: "bob",
                displayName: "ボブ",
                content: "DM内の検索対象メッセージ",
                isEdited: false,
                isDeleted: false,
                createdAt: "2026-01-01T00:00:00.000Z",
                reactions: [],
                attachments: [],
                parentMessageId: null,
                replyCount: 0,
              },
              channel: { id: "dm1", name: null, type: "dm" },
            },
          ],
        }),
      )
      .mockResolvedValueOnce(jsonResponse(200, { channelId: "dm1", lastReadAt: "2026-01-01T00:00:00.000Z" }))
      .mockResolvedValueOnce(jsonResponse(200, { messages: [] }));

    const user = userEvent.setup();
    render(<WorkspaceDashboard token="tok" currentUserId="u1" />);

    await user.click(await screen.findByRole("button", { name: "テスト団" }));
    await screen.findByLabelText("検索キーワード");
    await user.type(screen.getByLabelText("検索キーワード"), "DM内");
    await user.click(screen.getByRole("button", { name: "検索" }));

    const result = await screen.findByText(/DM内の検索対象メッセージ/);
    await user.click(result);

    expect(await screen.findByText("# ボブ")).toBeInTheDocument();
  });
});

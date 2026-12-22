import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import ChannelChat from "./ChannelChat";

const originalFetch = global.fetch;

function jsonResponse(status: number, body: unknown) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: () => Promise.resolve(body),
  };
}

function buildMessage(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    id: "m1",
    channelId: "c1",
    userId: "u1",
    username: "alice",
    displayName: "アリス",
    content: "こんにちは",
    isEdited: false,
    isDeleted: false,
    createdAt: "2026-01-01T00:00:00.000Z",
    reactions: [],
    attachments: [],
    ...overrides,
  };
}

const handlers: Record<string, (payload: unknown) => void> = {};
const emit = vi.fn();
const disconnect = vi.fn();
let mockConnected = true;

vi.mock("@/lib/socket", () => ({
  createSocket: () => ({
    on: (event: string, handler: (payload: unknown) => void) => {
      handlers[event] = handler;
    },
    emit,
    disconnect,
    get connected() {
      return mockConnected;
    },
  }),
}));

const channel = { id: "c1", workspaceId: "w1", name: "general", type: "public" };

describe("ChannelChat", () => {
  afterEach(() => {
    global.fetch = originalFetch;
    vi.clearAllMocks();
    for (const key of Object.keys(handlers)) delete handlers[key];
    mockConnected = true;
  });

  it("履歴を取得して表示する", async () => {
    global.fetch = vi.fn().mockResolvedValueOnce(jsonResponse(200, { messages: [buildMessage()] }));

    render(<ChannelChat token="tok" channel={channel} currentUserId="u1" />);
    await screen.findByLabelText("メッセージ");
    handlers["connect"]?.(undefined);

    expect(await screen.findByText("こんにちは")).toBeInTheDocument();
  });

  it("再接続時は最新分の再取得に加え、保持している最新メッセージ以降(after)も取得する", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse(200, {
          messages: [buildMessage({ createdAt: "2026-01-01T00:00:00.000Z" })],
        }),
      )
      .mockResolvedValueOnce(jsonResponse(200, { messages: [] }))
      .mockResolvedValueOnce(jsonResponse(200, { messages: [] }));
    global.fetch = fetchMock;

    render(<ChannelChat token="tok" channel={channel} currentUserId="u1" />);
    await screen.findByLabelText("メッセージ");
    handlers["connect"]?.(undefined);
    await screen.findByText("こんにちは");

    handlers["connect"]?.(undefined);

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));
    const afterCallUrl = fetchMock.mock.calls
      .map((call) => call[0] as string)
      .find((url) => url.includes("after="));
    expect(afterCallUrl).toContain(`after=${encodeURIComponent("2026-01-01T00:00:00.000Z")}`);
  });

  it("message:newが履歴取得の完了より先に届いても失われない", async () => {
    let resolveFetch: (value: unknown) => void = () => {};
    global.fetch = vi.fn().mockReturnValueOnce(
      new Promise((resolve) => {
        resolveFetch = resolve;
      }),
    );

    render(<ChannelChat token="tok" channel={channel} currentUserId="u1" />);
    await screen.findByLabelText("メッセージ");
    handlers["connect"]?.(undefined);

    handlers["message:new"]?.({
      message: buildMessage({
        id: "m2",
        content: "先に届いたメッセージ",
        createdAt: "2026-01-01T00:00:01.000Z",
      }),
    });
    expect(await screen.findByText("先に届いたメッセージ")).toBeInTheDocument();

    resolveFetch(jsonResponse(200, { messages: [buildMessage({ content: "履歴メッセージ" })] }));

    expect(await screen.findByText("履歴メッセージ")).toBeInTheDocument();
    expect(await screen.findByText("先に届いたメッセージ")).toBeInTheDocument();
  });

  it("送信したメッセージがerrorで拒否された場合は入力内容を復元する", async () => {
    global.fetch = vi.fn().mockResolvedValueOnce(jsonResponse(200, { messages: [] }));

    const user = userEvent.setup();
    render(<ChannelChat token="tok" channel={channel} currentUserId="u1" />);

    const input = await screen.findByLabelText("メッセージ");
    await user.type(input, "拒否されるメッセージ");
    await user.click(screen.getByRole("button", { name: "送信" }));
    expect(input).toHaveValue("");

    handlers["error"]?.({ code: "FORBIDDEN", message: "このチャンネルにアクセスできません" });

    expect(await screen.findByText("このチャンネルにアクセスできません")).toBeInTheDocument();
    expect(input).toHaveValue("拒否されるメッセージ");
  });

  it("接続時にchannel:joinを送信する", async () => {
    global.fetch = vi.fn().mockResolvedValueOnce(jsonResponse(200, { messages: [] }));

    render(<ChannelChat token="tok" channel={channel} currentUserId="u1" />);

    await screen.findByLabelText("メッセージ");
    handlers["connect"]?.(undefined);

    expect(emit).toHaveBeenCalledWith("channel:join", { channelId: "c1" });
  });

  it("message:newを受信するとメッセージ一覧に追加される", async () => {
    global.fetch = vi.fn().mockResolvedValueOnce(jsonResponse(200, { messages: [] }));

    render(<ChannelChat token="tok" channel={channel} currentUserId="u1" />);

    await screen.findByLabelText("メッセージ");
    handlers["message:new"]?.({
      message: buildMessage({ id: "m2", content: "新着メッセージ", createdAt: "2026-01-01T00:00:01.000Z" }),
    });

    expect(await screen.findByText("新着メッセージ")).toBeInTheDocument();
  });

  it("送信するとmessage:sendイベントが発行され入力欄がクリアされる", async () => {
    global.fetch = vi.fn().mockResolvedValueOnce(jsonResponse(200, { messages: [] }));

    const user = userEvent.setup();
    render(<ChannelChat token="tok" channel={channel} currentUserId="u1" />);

    const input = await screen.findByLabelText("メッセージ");
    await user.type(input, "送信テスト");
    await user.click(screen.getByRole("button", { name: "送信" }));

    expect(emit).toHaveBeenCalledWith("message:send", { channelId: "c1", content: "送信テスト" });
    expect(input).toHaveValue("");
  });

  it("Socket.io未接続時はREST送信にフォールバックする", async () => {
    mockConnected = false;
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse(201, { message: buildMessage({ id: "m3", content: "オフライン送信" }) }),
      );

    const user = userEvent.setup();
    render(<ChannelChat token="tok" channel={channel} currentUserId="u1" />);

    const input = await screen.findByLabelText("メッセージ");
    await user.type(input, "オフライン送信");
    await user.click(screen.getByRole("button", { name: "送信" }));

    expect(emit).not.toHaveBeenCalledWith("message:send", expect.anything());
    expect(await screen.findByText("オフライン送信")).toBeInTheDocument();
    expect(input).toHaveValue("");
  });

  it("REST送信フォールバックが失敗した場合は入力内容を復元しエラーを表示する", async () => {
    mockConnected = false;
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse(403, { error: { message: "このチャンネルにアクセスできません" } }),
      );

    const user = userEvent.setup();
    render(<ChannelChat token="tok" channel={channel} currentUserId="u1" />);

    const input = await screen.findByLabelText("メッセージ");
    await user.type(input, "失敗する送信");
    await user.click(screen.getByRole("button", { name: "送信" }));

    expect(await screen.findByText("このチャンネルにアクセスできません")).toBeInTheDocument();
    expect(input).toHaveValue("失敗する送信");
  });

  it("自分のメッセージは編集でき、保存すると更新される", async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(200, { messages: [buildMessage()] }))
      .mockResolvedValueOnce(
        jsonResponse(200, { message: buildMessage({ content: "編集後", isEdited: true }) }),
      );

    const user = userEvent.setup();
    render(<ChannelChat token="tok" channel={channel} currentUserId="u1" />);
    await screen.findByLabelText("メッセージ");
    handlers["connect"]?.(undefined);
    await screen.findByText("こんにちは");

    await user.click(screen.getByRole("button", { name: "編集" }));
    const editInput = screen.getByLabelText("メッセージを編集");
    await user.clear(editInput);
    await user.type(editInput, "編集後");
    await user.click(screen.getByRole("button", { name: "保存" }));

    expect(await screen.findByText("編集後")).toBeInTheDocument();
    expect(await screen.findByText("(編集済み)")).toBeInTheDocument();
  });

  it("編集を開くと、別セッションでの更新後の最新本文が表示される", async () => {
    global.fetch = vi.fn().mockResolvedValueOnce(jsonResponse(200, { messages: [buildMessage()] }));

    const user = userEvent.setup();
    render(<ChannelChat token="tok" channel={channel} currentUserId="u1" />);
    await screen.findByLabelText("メッセージ");
    handlers["connect"]?.(undefined);
    await screen.findByText("こんにちは");

    handlers["message:update"]?.({
      message: buildMessage({ content: "別セッションでの編集後", isEdited: true }),
    });
    await screen.findByText("別セッションでの編集後");

    await user.click(screen.getByRole("button", { name: "編集" }));

    expect(screen.getByLabelText("メッセージを編集")).toHaveValue("別セッションでの編集後");
  });

  it("他人のメッセージには編集・削除ボタンが表示されない", async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(200, { messages: [buildMessage({ userId: "other" })] }));

    render(<ChannelChat token="tok" channel={channel} currentUserId="u1" />);
    await screen.findByLabelText("メッセージ");
    handlers["connect"]?.(undefined);
    await screen.findByText("こんにちは");

    expect(screen.queryByRole("button", { name: "編集" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "削除" })).not.toBeInTheDocument();
  });

  it("自分のメッセージを削除すると削除済み表示になる", async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(200, { messages: [buildMessage()] }))
      .mockResolvedValueOnce(jsonResponse(200, { message: buildMessage({ isDeleted: true }) }));

    const user = userEvent.setup();
    render(<ChannelChat token="tok" channel={channel} currentUserId="u1" />);
    await screen.findByLabelText("メッセージ");
    handlers["connect"]?.(undefined);
    await screen.findByText("こんにちは");

    await user.click(screen.getByRole("button", { name: "削除" }));

    expect(await screen.findByText("このメッセージは削除されました")).toBeInTheDocument();
  });

  it("絵文字ボタンを押すとリアクションがトグルされる", async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(200, { messages: [buildMessage()] }))
      .mockResolvedValueOnce(jsonResponse(200, { reactions: [{ emoji: "👍", userIds: ["u1"] }] }));

    const user = userEvent.setup();
    render(<ChannelChat token="tok" channel={channel} currentUserId="u1" />);
    await screen.findByLabelText("メッセージ");
    handlers["connect"]?.(undefined);
    await screen.findByText("こんにちは");

    await user.click(screen.getByRole("button", { name: "👍" }));

    expect(await screen.findByRole("button", { name: "👍 1" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("reaction:addイベントを受信するとリアクション数が更新される", async () => {
    global.fetch = vi.fn().mockResolvedValueOnce(jsonResponse(200, { messages: [buildMessage()] }));

    render(<ChannelChat token="tok" channel={channel} currentUserId="u1" />);
    await screen.findByLabelText("メッセージ");
    handlers["connect"]?.(undefined);
    await screen.findByText("こんにちは");

    handlers["reaction:add"]?.({ messageId: "m1", reactions: [{ emoji: "❤️", userIds: ["other"] }] });

    expect(await screen.findByRole("button", { name: "❤️ 1" })).toBeInTheDocument();
  });

  it("削除に失敗した場合はエラーを表示し、削除済み表示にはしない", async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(200, { messages: [buildMessage()] }))
      .mockResolvedValueOnce(
        jsonResponse(403, { error: { code: "FORBIDDEN", message: "自分が投稿したメッセージではありません" } }),
      );

    const user = userEvent.setup();
    render(<ChannelChat token="tok" channel={channel} currentUserId="u1" />);
    await screen.findByLabelText("メッセージ");
    handlers["connect"]?.(undefined);
    await screen.findByText("こんにちは");

    await user.click(screen.getByRole("button", { name: "削除" }));

    expect(await screen.findByText("自分が投稿したメッセージではありません")).toBeInTheDocument();
    expect(screen.getByText("こんにちは")).toBeInTheDocument();
  });

  it("画像を添付したメッセージはimgタグで表示される(F-015)", async () => {
    global.fetch = vi.fn().mockResolvedValueOnce(
      jsonResponse(200, {
        messages: [
          buildMessage({
            content: "",
            attachments: [
              { url: "https://res.cloudinary.com/demo/image/upload/v1/sample.png", fileType: "image" },
            ],
          }),
        ],
      }),
    );

    render(<ChannelChat token="tok" channel={channel} currentUserId="u1" />);
    await screen.findByLabelText("メッセージ");
    handlers["connect"]?.(undefined);

    const img = await screen.findByAltText("添付画像");
    expect(img).toHaveAttribute(
      "src",
      "https://res.cloudinary.com/demo/image/upload/v1/sample.png",
    );
  });

  it("ファイルを選択して送信すると、アップロード後に添付付きでmessage:sendイベントが発行される", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(
      jsonResponse(201, {
        attachment: { url: "https://res.cloudinary.com/demo/image/upload/v1/sample.png", fileType: "image" },
      }),
    );
    global.fetch = fetchMock;

    const user = userEvent.setup();
    render(<ChannelChat token="tok" channel={channel} currentUserId="u1" />);

    const fileInput = await screen.findByLabelText("ファイルを添付(画像・動画、10MBまで)");
    const file = new File(["dummy"], "sample.png", { type: "image/png" });
    await user.upload(fileInput, file);
    await screen.findByText("添付済み");

    await user.click(screen.getByRole("button", { name: "送信" }));

    await waitFor(() =>
      expect(emit).toHaveBeenCalledWith("message:send", {
        channelId: "c1",
        content: "",
        attachment: { url: "https://res.cloudinary.com/demo/image/upload/v1/sample.png", fileType: "image" },
      }),
    );
  });

  it("アップロード済みの添付でメッセージ送信が失敗した場合、添付情報を失わず再送信できる", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse(201, {
          attachment: { url: "https://res.cloudinary.com/demo/image/upload/v1/sample.png", fileType: "image" },
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse(403, { error: { message: "このチャンネルにアクセスできません" } }),
      );
    global.fetch = fetchMock;
    mockConnected = false;

    const user = userEvent.setup();
    render(<ChannelChat token="tok" channel={channel} currentUserId="u1" />);

    const fileInput = await screen.findByLabelText("ファイルを添付(画像・動画、10MBまで)");
    const file = new File(["dummy"], "sample.png", { type: "image/png" });
    await user.upload(fileInput, file);
    await screen.findByText("添付済み");

    await user.click(screen.getByRole("button", { name: "送信" }));

    expect(await screen.findByText("このチャンネルにアクセスできません")).toBeInTheDocument();
    expect(await screen.findByText("添付済み")).toBeInTheDocument();
  });

  it("画像・動画以外のファイルを選択するとエラーを表示しアップロードしない", async () => {
    global.fetch = vi.fn().mockResolvedValueOnce(jsonResponse(200, { messages: [] }));

    // accept属性によるブラウザ側のフィルタリングを無効にし、クライアント側バリデーションを検証する
    const user = userEvent.setup({ applyAccept: false });
    render(<ChannelChat token="tok" channel={channel} currentUserId="u1" />);

    const fileInput = await screen.findByLabelText("ファイルを添付(画像・動画、10MBまで)");
    const file = new File(["dummy"], "sample.pdf", { type: "application/pdf" });
    await user.upload(fileInput, file);

    expect(await screen.findByText("画像・動画ファイルのみ添付できます")).toBeInTheDocument();
    expect(emit).not.toHaveBeenCalledWith("message:send", expect.anything());
  });

  it("返信件数が1件以上の場合はメッセージ一覧に件数が表示される", async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(200, { messages: [buildMessage({ replyCount: 2 })] }));

    render(<ChannelChat token="tok" channel={channel} currentUserId="u1" />);
    await screen.findByLabelText("メッセージ");
    handlers["connect"]?.(undefined);

    expect(await screen.findByText("返信2件")).toBeInTheDocument();
  });

  it("スレッドで返信をクリックするとスレッドパネルが開き、返信一覧を取得して表示する", async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(200, { messages: [buildMessage()] }))
      .mockResolvedValueOnce(
        jsonResponse(200, {
          parentMessage: buildMessage({ replyCount: 1 }),
          replies: [buildMessage({ id: "r1", content: "返信本文", parentMessageId: "m1" })],
        }),
      );

    const user = userEvent.setup();
    render(<ChannelChat token="tok" channel={channel} currentUserId="u1" />);
    await screen.findByLabelText("メッセージ");
    handlers["connect"]?.(undefined);
    await screen.findByText("こんにちは");

    await user.click(screen.getByRole("button", { name: "スレッドで返信" }));

    expect(await screen.findByLabelText("スレッドパネル")).toBeInTheDocument();
    expect(await screen.findByText("返信本文")).toBeInTheDocument();
  });

  it("スレッドパネルから返信を送信するとthread:reply:sendイベントが発行される", async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(200, { messages: [buildMessage()] }))
      .mockResolvedValueOnce(
        jsonResponse(200, { parentMessage: buildMessage(), replies: [] }),
      );

    const user = userEvent.setup();
    render(<ChannelChat token="tok" channel={channel} currentUserId="u1" />);
    await screen.findByLabelText("メッセージ");
    handlers["connect"]?.(undefined);
    await screen.findByText("こんにちは");

    await user.click(screen.getByRole("button", { name: "スレッドで返信" }));
    await screen.findByLabelText("スレッドパネル");

    const replyInput = screen.getByLabelText("返信");
    await user.type(replyInput, "返信テスト");
    await user.click(screen.getByRole("button", { name: "返信を送信" }));

    expect(emit).toHaveBeenCalledWith("thread:reply:send", {
      channelId: "c1",
      parentMessageId: "m1",
      content: "返信テスト",
    });
    expect(replyInput).toHaveValue("");
  });

  it("thread:replyイベントを受信すると、開いているスレッドに返信が追加される", async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(200, { messages: [buildMessage()] }))
      .mockResolvedValueOnce(
        jsonResponse(200, { parentMessage: buildMessage(), replies: [] }),
      );

    const user = userEvent.setup();
    render(<ChannelChat token="tok" channel={channel} currentUserId="u1" />);
    await screen.findByLabelText("メッセージ");
    handlers["connect"]?.(undefined);
    await screen.findByText("こんにちは");

    await user.click(screen.getByRole("button", { name: "スレッドで返信" }));
    await screen.findByLabelText("スレッドパネル");

    handlers["thread:reply"]?.({
      message: buildMessage({ id: "r1", content: "リアルタイム返信", parentMessageId: "m1" }),
    });

    expect(await screen.findByText("リアルタイム返信")).toBeInTheDocument();
  });

  it("閉じるボタンでスレッドパネルを閉じられる", async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(200, { messages: [buildMessage()] }))
      .mockResolvedValueOnce(
        jsonResponse(200, { parentMessage: buildMessage(), replies: [] }),
      );

    const user = userEvent.setup();
    render(<ChannelChat token="tok" channel={channel} currentUserId="u1" />);
    await screen.findByLabelText("メッセージ");
    handlers["connect"]?.(undefined);
    await screen.findByText("こんにちは");

    await user.click(screen.getByRole("button", { name: "スレッドで返信" }));
    await screen.findByLabelText("スレッドパネル");

    await user.click(screen.getByRole("button", { name: "閉じる" }));

    expect(screen.queryByLabelText("スレッドパネル")).not.toBeInTheDocument();
  });
});

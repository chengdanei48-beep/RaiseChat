import { render, screen } from "@testing-library/react";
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

const handlers: Record<string, (payload: unknown) => void> = {};
const emit = vi.fn();
const disconnect = vi.fn();

vi.mock("@/lib/socket", () => ({
  createSocket: () => ({
    on: (event: string, handler: (payload: unknown) => void) => {
      handlers[event] = handler;
    },
    emit,
    disconnect,
  }),
}));

const channel = { id: "c1", workspaceId: "w1", name: "general", type: "public" };

describe("ChannelChat", () => {
  afterEach(() => {
    global.fetch = originalFetch;
    vi.clearAllMocks();
    for (const key of Object.keys(handlers)) delete handlers[key];
  });

  it("履歴を取得して表示する", async () => {
    global.fetch = vi.fn().mockResolvedValueOnce(
      jsonResponse(200, {
        messages: [
          {
            id: "m1",
            channelId: "c1",
            userId: "u1",
            username: "alice",
            displayName: "アリス",
            content: "こんにちは",
            createdAt: "2026-01-01T00:00:00.000Z",
          },
        ],
      }),
    );

    render(<ChannelChat token="tok" channel={channel} />);
    await screen.findByLabelText("メッセージ");
    handlers["connect"]?.(undefined);

    expect(await screen.findByText("こんにちは")).toBeInTheDocument();
  });

  it("message:newが履歴取得の完了より先に届いても失われない", async () => {
    let resolveFetch: (value: unknown) => void = () => {};
    global.fetch = vi.fn().mockReturnValueOnce(
      new Promise((resolve) => {
        resolveFetch = resolve;
      }),
    );

    render(<ChannelChat token="tok" channel={channel} />);
    await screen.findByLabelText("メッセージ");
    handlers["connect"]?.(undefined);

    handlers["message:new"]?.({
      message: {
        id: "m2",
        channelId: "c1",
        userId: "u1",
        username: "alice",
        displayName: "アリス",
        content: "先に届いたメッセージ",
        createdAt: "2026-01-01T00:00:01.000Z",
      },
    });
    expect(await screen.findByText("先に届いたメッセージ")).toBeInTheDocument();

    resolveFetch(
      jsonResponse(200, {
        messages: [
          {
            id: "m1",
            channelId: "c1",
            userId: "u1",
            username: "alice",
            displayName: "アリス",
            content: "履歴メッセージ",
            createdAt: "2026-01-01T00:00:00.000Z",
          },
        ],
      }),
    );

    expect(await screen.findByText("履歴メッセージ")).toBeInTheDocument();
    expect(await screen.findByText("先に届いたメッセージ")).toBeInTheDocument();
  });

  it("送信したメッセージがerrorで拒否された場合は入力内容を復元する", async () => {
    global.fetch = vi.fn().mockResolvedValueOnce(jsonResponse(200, { messages: [] }));

    const user = userEvent.setup();
    render(<ChannelChat token="tok" channel={channel} />);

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

    render(<ChannelChat token="tok" channel={channel} />);

    await screen.findByLabelText("メッセージ");
    handlers["connect"]?.(undefined);

    expect(emit).toHaveBeenCalledWith("channel:join", { channelId: "c1" });
  });

  it("message:newを受信するとメッセージ一覧に追加される", async () => {
    global.fetch = vi.fn().mockResolvedValueOnce(jsonResponse(200, { messages: [] }));

    render(<ChannelChat token="tok" channel={channel} />);

    await screen.findByLabelText("メッセージ");
    handlers["message:new"]?.({
      message: {
        id: "m2",
        channelId: "c1",
        userId: "u1",
        username: "alice",
        displayName: "アリス",
        content: "新着メッセージ",
        createdAt: "2026-01-01T00:00:01.000Z",
      },
    });

    expect(await screen.findByText("新着メッセージ")).toBeInTheDocument();
  });

  it("送信するとmessage:sendイベントが発行され入力欄がクリアされる", async () => {
    global.fetch = vi.fn().mockResolvedValueOnce(jsonResponse(200, { messages: [] }));

    const user = userEvent.setup();
    render(<ChannelChat token="tok" channel={channel} />);

    const input = await screen.findByLabelText("メッセージ");
    await user.type(input, "送信テスト");
    await user.click(screen.getByRole("button", { name: "送信" }));

    expect(emit).toHaveBeenCalledWith("message:send", { channelId: "c1", content: "送信テスト" });
    expect(input).toHaveValue("");
  });
});

import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import WorkspaceDashboard from "./WorkspaceDashboard";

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
      );

    render(<WorkspaceDashboard token="tok" />);

    expect(await screen.findByRole("button", { name: "テスト団" })).toBeInTheDocument();
  });

  it("ワークスペースを新規作成すると一覧に追加される", async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(200, { workspaces: [] }))
      .mockResolvedValueOnce(
        jsonResponse(201, { workspace: { id: "w2", name: "新団体", ownerId: "u1" } }),
      );

    const user = userEvent.setup();
    render(<WorkspaceDashboard token="tok" />);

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
      .mockResolvedValueOnce(
        jsonResponse(200, { channels: [{ id: "c1", workspaceId: "w1", name: "general", type: "public" }] }),
      );

    const user = userEvent.setup();
    render(<WorkspaceDashboard token="tok" />);

    await user.click(await screen.findByRole("button", { name: "テスト団" }));

    expect(await screen.findByText("# general")).toBeInTheDocument();
  });

  it("チャンネルを新規作成すると一覧に追加される", async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse(200, { workspaces: [{ id: "w1", name: "テスト団", ownerId: "u1", role: "owner" }] }),
      )
      .mockResolvedValueOnce(jsonResponse(200, { channels: [] }))
      .mockResolvedValueOnce(
        jsonResponse(201, { channel: { id: "c2", workspaceId: "w1", name: "random", type: "public" } }),
      );

    const user = userEvent.setup();
    render(<WorkspaceDashboard token="tok" />);

    await user.click(await screen.findByRole("button", { name: "テスト団" }));
    await screen.findByLabelText("チャンネル名");
    await user.type(screen.getByLabelText("チャンネル名"), "random");
    await user.click(screen.getByRole("button", { name: "パブリックチャンネルを作成" }));

    expect(await screen.findByText("# random")).toBeInTheDocument();
  });
});

import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import ProfileSettings from "./ProfileSettings";

const originalFetch = global.fetch;

function jsonResponse(status: number, body: unknown) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: () => Promise.resolve(body),
  };
}

const baseProfile = {
  id: "u1",
  username: "taro",
  displayName: "太郎",
  status: "",
  avatarUrl: null,
};

describe("ProfileSettings", () => {
  afterEach(() => {
    global.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("avatarUrlを入力し画像が読み込めるとプレビューを表示する", async () => {
    global.fetch = vi.fn().mockResolvedValueOnce(jsonResponse(200, { user: baseProfile }));

    const user = userEvent.setup();
    render(<ProfileSettings token="tok" />);

    await screen.findByLabelText("表示名");
    const avatarInput = screen.getByLabelText("アバター画像URL");
    await user.type(avatarInput, "https://example.com/avatar.png");

    const preview = screen.getByAltText("アバタープレビュー") as HTMLImageElement;
    expect(preview).toHaveStyle({ display: "none" });

    preview.dispatchEvent(new Event("load"));

    await waitFor(() => expect(preview).toHaveStyle({ display: "block" }));
  });

  it("画像の読み込みに失敗した場合はプレビューを表示しない", async () => {
    global.fetch = vi.fn().mockResolvedValueOnce(jsonResponse(200, { user: baseProfile }));

    const user = userEvent.setup();
    render(<ProfileSettings token="tok" />);

    await screen.findByLabelText("表示名");
    const avatarInput = screen.getByLabelText("アバター画像URL");
    await user.type(avatarInput, "not-a-valid-url");

    const preview = screen.getByAltText("アバタープレビュー") as HTMLImageElement;
    preview.dispatchEvent(new Event("load"));
    await waitFor(() => expect(preview).toHaveStyle({ display: "block" }));

    preview.dispatchEvent(new Event("error"));

    await waitFor(() => expect(preview).toHaveStyle({ display: "none" }));
  });

  it("avatarUrlが空のときはプレビューを表示しない", async () => {
    global.fetch = vi.fn().mockResolvedValueOnce(jsonResponse(200, { user: baseProfile }));

    render(<ProfileSettings token="tok" />);

    await screen.findByLabelText("表示名");
    expect(screen.queryByAltText("アバタープレビュー")).not.toBeInTheDocument();
  });
});

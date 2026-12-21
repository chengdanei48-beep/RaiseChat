import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AuthPage from "./AuthPage";

const originalFetch = global.fetch;

function jsonResponse(status: number, body: unknown) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: () => Promise.resolve(body),
  };
}

describe("AuthPage", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    global.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("未ログイン時はログインフォームを表示する", async () => {
    global.fetch = vi.fn().mockResolvedValue(jsonResponse(401, {}));
    render(<AuthPage />);
    expect(await screen.findByLabelText("ユーザーID")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "ログイン" })).toBeInTheDocument();
  });

  it("ログイン成功でようこそ画面に切り替わる", async () => {
    global.fetch = vi.fn().mockResolvedValueOnce(
      jsonResponse(200, {
        token: "jwt-token",
        user: { id: "1", username: "alice", displayName: "alice" },
      }),
    );

    const user = userEvent.setup();
    render(<AuthPage />);

    await screen.findByLabelText("ユーザーID");
    await user.type(screen.getByLabelText("ユーザーID"), "alice");
    await user.type(screen.getByLabelText("パスワード"), "password123");
    await user.click(screen.getByRole("button", { name: "ログイン" }));

    expect(await screen.findByText(/alice さん/)).toBeInTheDocument();
    expect(window.localStorage.getItem("raisechat_token")).toBe("jwt-token");
  });

  it("ログイン失敗時はエラーメッセージを表示する", async () => {
    global.fetch = vi.fn().mockResolvedValueOnce(
      jsonResponse(401, {
        error: {
          code: "INVALID_CREDENTIALS",
          message: "ユーザーIDまたはパスワードが違います",
        },
      }),
    );

    const user = userEvent.setup();
    render(<AuthPage />);

    await screen.findByLabelText("ユーザーID");
    await user.type(screen.getByLabelText("ユーザーID"), "alice");
    await user.type(screen.getByLabelText("パスワード"), "wrongpass");
    await user.click(screen.getByRole("button", { name: "ログイン" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "ユーザーIDまたはパスワードが違います",
    );
  });

  it("保存済みトークンがあればログイン済み画面を表示する", async () => {
    window.localStorage.setItem("raisechat_token", "existing-token");
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse(200, { user: { id: "1", username: "bob", displayName: "bob" } }),
      );

    render(<AuthPage />);

    expect(await screen.findByText(/bob さん/)).toBeInTheDocument();
  });

  it("ログアウトでログインフォームに戻る", async () => {
    window.localStorage.setItem("raisechat_token", "existing-token");
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse(200, { user: { id: "1", username: "bob", displayName: "bob" } }),
      )
      .mockResolvedValueOnce(jsonResponse(204, {}));

    const user = userEvent.setup();
    render(<AuthPage />);

    await screen.findByText(/bob さん/);
    await user.click(screen.getByRole("button", { name: "ログアウト" }));

    await waitFor(() => {
      expect(window.localStorage.getItem("raisechat_token")).toBeNull();
    });
    expect(await screen.findByLabelText("ユーザーID")).toBeInTheDocument();
  });
});

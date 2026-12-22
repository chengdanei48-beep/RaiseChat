import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../app.js";
import { prisma } from "../lib/prisma.js";

const { uploadMock } = vi.hoisted(() => ({
  uploadMock: vi.fn(),
}));

// 実際のCloudinary APIを呼び出さず、SDKのアップロード結果をモックする
// (外部サービスへの実アップロードはCIで行わない。手元でのE2E動作確認はdocs/api.md参照)
vi.mock("cloudinary", () => ({
  v2: {
    config: vi.fn(),
    uploader: {
      upload_stream: (
        _options: unknown,
        callback: (err: Error | null, result: { secure_url: string } | null) => void,
      ) => ({
        end: () => {
          const result = uploadMock();
          if (result instanceof Error) {
            callback(result, null);
          } else {
            callback(null, result);
          }
        },
      }),
    },
  },
}));

const app = createApp();
const createdUsernames: string[] = [];

function uniqueUsername() {
  const username = `test_${randomUUID().replace(/-/g, "").slice(0, 16)}`;
  createdUsernames.push(username);
  return username;
}

async function registerAndLogin() {
  const username = uniqueUsername();
  await request(app).post("/api/auth/register").send({ username, password: "password123" });
  const res = await request(app)
    .post("/api/auth/login")
    .send({ username, password: "password123" });
  return { token: res.body.token as string };
}

afterEach(() => {
  uploadMock.mockReset();
});

afterAll(async () => {
  await prisma.user.deleteMany({ where: { username: { in: createdUsernames } } });
  await prisma.$disconnect();
});

describe("POST /api/attachments", () => {
  it("画像ファイルをアップロードするとCloudinaryのURLが返る", async () => {
    uploadMock.mockReturnValue({
      secure_url: "https://res.cloudinary.com/demo/image/upload/v1/sample.png",
    });
    const { token } = await registerAndLogin();

    const res = await request(app)
      .post("/api/attachments")
      .set("Authorization", `Bearer ${token}`)
      .attach("file", Buffer.from("fake-image-bytes"), {
        filename: "sample.png",
        contentType: "image/png",
      });

    expect(res.status).toBe(201);
    expect(res.body.attachment).toEqual({
      url: "https://res.cloudinary.com/demo/image/upload/v1/sample.png",
      fileType: "image",
    });
  });

  it("動画ファイルをアップロードできる", async () => {
    uploadMock.mockReturnValue({
      secure_url: "https://res.cloudinary.com/demo/video/upload/v1/sample.mp4",
    });
    const { token } = await registerAndLogin();

    const res = await request(app)
      .post("/api/attachments")
      .set("Authorization", `Bearer ${token}`)
      .attach("file", Buffer.from("fake-video-bytes"), {
        filename: "sample.mp4",
        contentType: "video/mp4",
      });

    expect(res.status).toBe(201);
    expect(res.body.attachment).toMatchObject({ fileType: "video" });
  });

  it("画像・動画以外のファイル形式は400", async () => {
    const { token } = await registerAndLogin();

    const res = await request(app)
      .post("/api/attachments")
      .set("Authorization", `Bearer ${token}`)
      .attach("file", Buffer.from("fake-pdf-bytes"), {
        filename: "sample.pdf",
        contentType: "application/pdf",
      });

    expect(res.status).toBe(400);
    expect(uploadMock).not.toHaveBeenCalled();
  });

  it("ファイルサイズが上限(10MB)を超える場合は400", async () => {
    const { token } = await registerAndLogin();
    const oversized = Buffer.alloc(10 * 1024 * 1024 + 1);

    const res = await request(app)
      .post("/api/attachments")
      .set("Authorization", `Bearer ${token}`)
      .attach("file", oversized, { filename: "big.png", contentType: "image/png" });

    expect(res.status).toBe(400);
  });

  it("ファイルが指定されていない場合は400", async () => {
    const { token } = await registerAndLogin();

    const res = await request(app).post("/api/attachments").set("Authorization", `Bearer ${token}`);

    expect(res.status).toBe(400);
  });

  it("未認証の場合は401", async () => {
    const res = await request(app)
      .post("/api/attachments")
      .attach("file", Buffer.from("fake-image-bytes"), {
        filename: "sample.png",
        contentType: "image/png",
      });

    expect(res.status).toBe(401);
  });

  it("Cloudinaryへのアップロードが失敗した場合は502", async () => {
    uploadMock.mockReturnValue(new Error("upload failed"));
    const { token } = await registerAndLogin();

    const res = await request(app)
      .post("/api/attachments")
      .set("Authorization", `Bearer ${token}`)
      .attach("file", Buffer.from("fake-image-bytes"), {
        filename: "sample.png",
        contentType: "image/png",
      });

    expect(res.status).toBe(502);
  });
});

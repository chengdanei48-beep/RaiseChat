import { v2 as cloudinary } from "cloudinary";

export type AttachmentFileType = "image" | "video";

export interface UploadedAttachment {
  url: string;
  fileType: AttachmentFileType;
}

// dotenvによる.env/.env.localの読み込み(src/index.ts)は、このモジュールの静的import完了後に
// 実行される。モジュール読み込み時にconfig()すると環境変数が未設定のまま呼ばれるため、
// JWT_SECRET(lib/jwt.ts)と同様にアップロード実行時まで遅延させる
function configureCloudinary() {
  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
  });
}

export function uploadAttachment(
  buffer: Buffer,
  fileType: AttachmentFileType,
): Promise<UploadedAttachment> {
  configureCloudinary();
  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      { resource_type: fileType === "image" ? "image" : "video" },
      (err, result) => {
        if (err || !result) {
          reject(err ?? new Error("Cloudinaryへのアップロードに失敗しました"));
          return;
        }
        resolve({ url: result.secure_url, fileType });
      },
    );
    stream.end(buffer);
  });
}

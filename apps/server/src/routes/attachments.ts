import { Router } from "express";
import multer from "multer";
import { attachmentFileTypeFromMime } from "../lib/validation.js";
import { uploadAttachment } from "../lib/cloudinary.js";
import { authenticate } from "../middleware/auth.js";

export const attachmentsRouter = Router();

attachmentsRouter.use(authenticate);

// 画像・動画のみ許可し、10MBまでに制限する(docs/features.md F-015)
const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024;

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_FILE_SIZE_BYTES },
  fileFilter: (_req, file, cb) => {
    if (attachmentFileTypeFromMime(file.mimetype) === null) {
      cb(new Error("INVALID_FILE_TYPE"));
      return;
    }
    cb(null, true);
  },
});

attachmentsRouter.post("/", (req, res) => {
  upload.single("file")(req, res, async (err) => {
    if (err) {
      let message = "ファイルのアップロードに失敗しました";
      if (err instanceof Error && err.message === "INVALID_FILE_TYPE") {
        message = "画像・動画ファイルのみ添付できます";
      } else if (err instanceof multer.MulterError && err.code === "LIMIT_FILE_SIZE") {
        message = "ファイルサイズは10MBまでです";
      }
      res.status(400).json({ error: { code: "INVALID_INPUT", message } });
      return;
    }

    if (!req.file) {
      res.status(400).json({ error: { code: "INVALID_INPUT", message: "ファイルが指定されていません" } });
      return;
    }

    const fileType = attachmentFileTypeFromMime(req.file.mimetype);
    if (!fileType) {
      res.status(400).json({ error: { code: "INVALID_INPUT", message: "画像・動画ファイルのみ添付できます" } });
      return;
    }

    try {
      const attachment = await uploadAttachment(req.file.buffer, fileType);
      res.status(201).json({ attachment });
    } catch (err) {
      // Cloudinary SDKのエラーにAPIキー等は含まれないが、念のためメッセージのみ記録する
      console.error(
        `Cloudinaryへのアップロードに失敗しました: ${err instanceof Error ? err.message : String(err)}`,
      );
      res
        .status(502)
        .json({ error: { code: "UPLOAD_FAILED", message: "ファイルのアップロードに失敗しました" } });
    }
  });
});

// Novels routes — POST /api/novels and GET /api/novels/:id/picture.
// Contract: create-novel.design.md §1.1/§1.2; data-model.md §3, §5, §6.
import { Router } from "express";
import { MAX_PICTURE_BYTES } from "./genres.js";
import { detectImageMime } from "./image.js";
import { collectErrors } from "./validation.js";
import { writePicture, unlinkPicture, absolutePathFor } from "./picture-storage.js";
import { insertNovel, findPictureById } from "./novels-repository.js";
import { validationError, pictureInvalidType, pictureTooLarge, internalError, sendError } from "./errors.js";

export const novelsRouter = Router();

novelsRouter.post("/novels", async (req, res) => {
  // req.rawBody / req.picture are produced by the picture middleware, which has
  // already enforced the size ceiling and parsed the multipart body.
  const { errors, values } = collectErrors(req.body ?? {});

  let picture = null;
  if (req.pictureBuffer && req.pictureBuffer.length > 0) {
    const size = req.pictureBuffer.length;
    if (size > MAX_PICTURE_BYTES) {
      return sendError(res, pictureTooLarge());
    }
    const mime = detectImageMime(req.pictureBuffer);
    if (!mime) {
      return sendError(res, pictureInvalidType());
    }
    picture = { mime, size };
  } else if (req.pictureTooLarge) {
    return sendError(res, pictureTooLarge());
  }

  if (Object.keys(errors).length > 0) {
    return sendError(res, validationError(errors));
  }

  let key = null;
  try {
    if (picture) {
      // File is written before the transaction; on failure it is unlinked.
      key = await writePicture(req.pictureBuffer, picture.mime);
      picture.key = key;
    }

    const dto = await insertNovel(values, picture);
    return res.status(201).json(dto);
  } catch (err) {
    if (key) await unlinkPicture(key);
    console.error("POST /api/novels failed:", err);
    return sendError(res, internalError());
  }
});

novelsRouter.get("/novels/:id/picture", async (req, res) => {
  const row = await findPictureById(req.params.id);
  if (!row || !row.picture_key) {
    return res.status(404).json({
      error: { code: "not_found", message: "No picture for this novel" },
    });
  }
  res.set({
    "Content-Type": row.picture_mime,
    "Content-Disposition": "inline",
    "X-Content-Type-Options": "nosniff",
    "Cache-Control": "private, max-age=300",
  });
  return res.sendFile(absolutePathFor(row.picture_key));
});

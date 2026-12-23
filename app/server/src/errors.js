// JSON error envelope — data-model.md §5.3.
// Shape: { error: { code, message, fields? } }

export function validationError(fields) {
  return {
    status: 400,
    body: {
      error: { code: "validation_error", message: "Validation failed", fields },
    },
  };
}

export function pictureInvalidType() {
  return {
    status: 400,
    body: {
      error: {
        code: "picture_invalid_type",
        message: "Validation failed",
        fields: {
          picture: "The picture must be a JPEG, PNG, WebP, or GIF file",
        },
      },
    },
  };
}

export function pictureTooLarge() {
  return {
    status: 413,
    body: {
      error: {
        code: "picture_too_large",
        message: "Validation failed",
        fields: { picture: "The picture must be at most 5 MB" },
      },
    },
  };
}

export function internalError() {
  return {
    status: 500,
    body: {
      error: {
        code: "internal_error",
        message: "Unexpected server failure",
        fields: {},
      },
    },
  };
}

export function sendError(res, err) {
  return res.status(err.status).json(err.body);
}

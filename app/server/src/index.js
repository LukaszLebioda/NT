import express from "express";
import cookieParser from "cookie-parser";
import { GENRES } from "./genres.js";
import { multipartMiddleware } from "./multipart.js";
import { novelsRouter } from "./novels-routes.js";

const app = express();
const port = process.env.PORT || 3000;

app.use(express.json());
app.use(cookieParser());

// Parse multipart/form-data before JSON; express.json() ignores it.
app.use(multipartMiddleware);

app.get("/health", (req, res) => {
  res.json({ status: "ok" });
});

// Canonical genre list for the create form (design §1.2, data-model §2.4).
app.get("/api/genres", (req, res) => {
  res.json({ items: GENRES });
});

app.use("/api", novelsRouter);

app.listen(port, () => {
  console.log(`NovelTracker API listening on http://localhost:${port}`);
});

export default app;

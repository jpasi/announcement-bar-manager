const path = require("path");
const express = require("express");
const { createRequestHandler } = require("@remix-run/express");

const BUILD_DIR = path.join(process.cwd(), "build");
const PORT = process.env.PORT || 3000;

const app = express();

app.use(express.static("public", { maxAge: "1h" }));
app.use(express.static("public/build", { immutable: true, maxAge: "1y" }));

app.get("/health", (_req, res) => {
  res.status(200).json({ status: "ok" });
});

app.all("*", createRequestHandler({ build: require(BUILD_DIR) }));

app.listen(PORT, "0.0.0.0", () => {
  console.log(`Server listening on port ${PORT}`);
});

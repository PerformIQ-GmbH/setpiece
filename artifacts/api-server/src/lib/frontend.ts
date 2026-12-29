import { existsSync } from "node:fs";
import path from "node:path";
import express, { type Express } from "express";

export function mountFrontend(app: Express, publicDirectory: string) {
  const indexFile = path.join(publicDirectory, "index.html");
  if (!existsSync(indexFile)) {
    throw new Error("Frontend build missing; build @workspace/setpiece before starting production.");
  }

  // Vite puts a content hash into these names, so a changed file always gets a new address.
  app.use("/assets", express.static(path.join(publicDirectory, "assets"), { index: false, immutable: true, maxAge: "1y" }));
  app.use(express.static(publicDirectory, { index: false }));
  app.get("/{*path}", (req, res, next) => {
    if (path.extname(req.path) || !req.accepts("html")) {
      next();
      return;
    }
    res.set("Cache-Control", "no-cache");
    res.sendFile("index.html", { root: publicDirectory });
  });
}

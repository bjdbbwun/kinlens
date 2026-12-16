import "dotenv/config";
import express from "express";
import path from "path";
import { createServer as createViteServer } from "vite";
import { createApiApp } from "./app";

// The local/dev/container entry point. The Vercel deployment never runs this:
// api/index.ts imports createApiApp from ./app directly.
async function startServer() {
  const app = createApiApp();
  // Hosts such as Render, Railway, Fly and Cloud Run inject the port they
  // expect the app to bind to; 3000 is only the local default.
  const PORT = Number(process.env.PORT) || 3000;
  // ---------------------------------------------------------------------
  // Vite Integration & Static File Serving
  // ---------------------------------------------------------------------

  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`[Sussbury Server] Full-stack Core active on port ${PORT}`);
  });
}

// On Vercel the API is served by api/index.ts, which imports createApiApp. Only
// a long-running process (local dev, a container, Render) starts the listener.
if (!process.env.VERCEL) {
  startServer();
}

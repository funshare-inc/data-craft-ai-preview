import path from "node:path";
import { createServer as createViteServer } from "vite";
import dotenv from "dotenv";
import { contactMailer } from "./contactApi";
import { createApp } from "./serverApp";

dotenv.config();

async function startServer() {
  const PORT = Number(process.env.PORT) || 3000;

  // 개발에서는 Vite 미들웨어가 화면을 주고, 운영에서는 빌드된 dist 를 준다.
  const devMiddleware =
    process.env.NODE_ENV !== "production"
      ? (await createViteServer({ server: { middlewareMode: true }, appType: "spa" })).middlewares
      : undefined;

  const app = createApp({
    mailer: () => contactMailer(process.env),
    staticDir: path.resolve("dist"),
    devMiddleware,
  });

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();

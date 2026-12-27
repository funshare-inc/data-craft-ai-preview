import path from 'node:path';
import express, { type RequestHandler } from 'express';
import { createContactHandler, type SendContactMail } from './contactApi';

// 화면의 App.tsx 와 글자 크기만 다른 이름은 쓰지 않는다. 글자 크기를 가리지 않는 맥의 디스크에서 './App' 이 이 파일로 풀린다.

/** vite.config.ts 의 base. 빌드 결과는 이 앞 주소에서 불리므로 같은 파일을 여기서도 준다. */
const BUILD_BASE = '/data-craft-ai-preview';

export interface AppOptions {
  /** 문의 메일을 보낼 함수. 설정이 없으면 null 을 준다. */
  mailer: () => SendContactMail | null;
  /** 빌드 결과(dist) 폴더. */
  staticDir: string;
  /** 개발 서버의 미들웨어(Vite). 있으면 빌드 결과 대신 이것이 화면과 파일을 준다. */
  devMiddleware?: RequestHandler;
}

export function createApp({ mailer, staticDir, devMiddleware }: AppOptions) {
  const app = express();
  app.use(express.json());
  app.post('/api/contact', createContactHandler(mailer));

  if (devMiddleware) {
    app.use(devMiddleware);
    return app;
  }

  const serveFiles = express.static(staticDir);
  app.use(serveFiles);
  app.use(BUILD_BASE, serveFiles);
  // 확장자가 있는 파일이 없으면 화면 대신 404 다. 그 밖의 길은 화면(index.html)이다.
  app.get('/{*path}', (req, res, next) => {
    if (path.extname(req.path)) return next();
    res.sendFile('index.html', { root: staticDir }, (error) => {
      if (error) next(error);
    });
  });
  return app;
}

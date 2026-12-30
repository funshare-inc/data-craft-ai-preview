# CLAUDE.md

이 파일은 Claude Code(claude.ai/code)가 이 저장소에서 작업할 때 참고하는 안내 문서입니다.

## 명령어

```bash
npm install       # 의존성 설치
npm run dev       # 개발 서버 실행 (Express + Vite 미들웨어) — http://localhost:3000
npm run build     # Vite 프로덕션 빌드
npm run preview   # 프로덕션 빌드 미리보기
npm run lint      # 타입 검사(tsc --noEmit)와 서버 · 화면 경계 검사
npm test          # 단위 시험 (vitest, tests/)
```

## 아키텍처

React 19 + TypeScript + Vite로 구축된 **DataCraft AI 마케팅/랜딩 페이지**이며, Express 백엔드로 서빙됩니다.

**서버 구조 (`server.ts` · `serverApp.ts`):** Express가 API와 프론트엔드를 함께 처리합니다. 앱은 `serverApp.ts` 의 `createApp` 이 만들고, 개발 모드에서는 Vite를 미들웨어로 붙이고(`middlewareMode: true`), 프로덕션에서는 정적 `dist/` 폴더를 서빙합니다. `vite dev`가 아닌 `tsx server.ts`로 실행됩니다.

**라우팅:** React Router 없이 `App.tsx`의 `currentPage` 상태로만 페이지를 전환합니다. 네비게이션은 `onNavigate` prop으로 전달된 `setCurrentPage`를 호출하는 방식입니다. 페이지: `home`, `company`, `pricing`, `contact`.

**다국어 처리:** `App.tsx`에 `language: 'ko' | 'en'` 상태가 있으며 모든 컴포넌트에 prop으로 전달됩니다. 외부 i18n 라이브러리 없이 각 컴포넌트 내부에서 `t` 객체나 조건식으로 문자열을 인라인 정의합니다.

**스타일링:** Tailwind CSS는 npm 패키지가 아닌 `index.html`의 CDN으로 로드됩니다(`tailwind.config.js` 없음). 커스텀 유틸리티(`glass-card`, `purple-glow`, `animate-float`)는 `index.html`의 `<style>` 블록에 정의되어 있습니다. 애니메이션은 **Framer Motion**을 사용합니다.

**문의 폼:** 보낼 서버 주소가 없는 빌드(배포 기본, GitHub Pages)에서는 `ContactPage.tsx`가 메일 앱을 엽니다. 빌드 값 `VITE_CONTACT_API`가 있으면 그 주소로, 개발 서버에서는 `/api/contact`로 POST 요청을 보내고, Express 서버가 **nodemailer**로 이메일을 발송합니다. 받기와 보내기는 `contactApi.ts`에 있습니다. `SMTP_HOST` · `SMTP_USER` · `SMTP_PASS` 가운데 하나라도 비어 있으면 보내지 않고 503(`MAIL_NOT_CONFIGURED`)으로 실패를 알립니다.

### 층과 경계

| 층 | 파일 | 맡은 일 |
|---|---|---|
| 시작 | `server.ts` | 환경 값을 읽고 앱을 만들어 포트를 연다. 개발 모드의 Vite 미들웨어도 여기서 붙인다 |
| 서버 앱 | `serverApp.ts` | Express 앱과 길(`/api/contact`, 정적 파일)을 만든다. 환경 값은 인자로 받는다 |
| 문의 API | `contactApi.ts` | 문의 받기와 메일 보내기 |
| 화면 | `index.tsx` · `App.tsx` · `components/` | 페이지 전환, 언어 상태, 화면 조각 |

- 부르는 방향은 `server.ts` → `serverApp.ts` → `contactApi.ts`, `index.tsx` → `App.tsx` → `components/` 입니다.
- 화면과 서버는 서로의 파일을 import 하지 않습니다. 둘 사이의 길은 HTTP(`/api/contact`) 하나입니다.
- 화면은 `express` · `nodemailer` · `dotenv` · node 내장 모듈을 부르지 않습니다.
- `npm run lint` 의 `scripts/check-boundaries.mjs` 가 위 두 규칙을 막습니다.
- `main` 에 올리면 `.github/workflows/deploy.yml` 이 `npm run lint` 와 `npm test` 를 먼저 돌리고, 하나라도 실패하면 배포하지 않습니다.

## 환경 변수

프로젝트 루트에 `.env` (또는 `.env.local`) 파일을 생성하세요:

```
GEMINI_API_KEY=   # Vite 클라이언트에 process.env.GEMINI_API_KEY로 노출
SMTP_HOST=        # 예: smtp.gmail.com
SMTP_PORT=        # 예: 587
SMTP_SECURE=      # true/false
SMTP_USER=        # SMTP 사용자명
SMTP_PASS=        # SMTP 비밀번호
```

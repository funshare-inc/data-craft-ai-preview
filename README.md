<div align="center">
<img width="1200" height="475" alt="GHBanner" src="https://github.com/user-attachments/assets/0aa67016-6eaf-458a-adb2-6e31a0763ed6" />
</div>

# Run and deploy your AI Studio app

This contains everything you need to run your app locally.

View your app in AI Studio: https://ai.studio/apps/608a5dc1-f3c4-49aa-8817-fa7578173ce2

## Run Locally

**Prerequisites:**  Node.js


1. Install dependencies:
   `npm install`
2. Set the `GEMINI_API_KEY` in [.env.local](.env.local) to your Gemini API key
3. Run the app:
   `npm run dev`

문의를 받을 서버 주소는 빌드할 때 `VITE_CONTACT_API` 로 줍니다. 비우면 문의 화면이 메일 앱을 엽니다(배포 기본).

## 시험

`npm test` 는 `tests/` 의 단위 시험을 돌립니다. 메일을 보내거나 바깥에 요청하지 않습니다.
화면 시험(`tests/app.test.tsx`)은 jsdom 으로 메뉴 이동 · 언어 바꾸기 · 문의 보내기를 봅니다. 화면 시험 파일은 이름을 `.test.tsx` 로 하고 첫 줄에 `// @vitest-environment jsdom` 을 적습니다.

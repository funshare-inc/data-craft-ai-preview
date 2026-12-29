import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    // 화면 시험(.test.tsx)은 파일 첫 줄에 @vitest-environment jsdom 을 적는다
    environment: 'node',
    include: ['tests/**/*.test.{ts,tsx}'],
  },
})

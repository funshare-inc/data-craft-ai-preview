import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    // 화면 시험(.test.tsx)은 파일 첫 줄에 @vitest-environment jsdom 을 적는다
    environment: 'node',
    include: ['tests/**/*.test.{ts,tsx}'],
    // 첫 화면은 요소가 많아 바쁜 PC 에서는 한 시험이 기본 5초를 넘길 수 있다
    testTimeout: 30_000,
  },
})

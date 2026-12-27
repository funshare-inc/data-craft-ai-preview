/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** 문의를 받을 서버 주소. 비우면 문의는 메일 앱을 연다. 빌드할 때 정한다. */
  readonly VITE_CONTACT_API?: string;
}

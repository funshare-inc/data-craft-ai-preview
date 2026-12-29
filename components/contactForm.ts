export interface ContactForm {
  name: string;
  email: string;
  type: string;
  message: string;
}

/** mailto 는 메일 앱을 열기만 했다. 보내기는 사람이 메일 앱에서 눌러야 끝난다. */
export type ContactResult = 'success' | 'error' | 'mailto';

export const EMPTY_CONTACT_FORM: ContactForm = { name: '', email: '', type: '비즈니스 도입 문의', message: '' };

export const HELP_EMAIL = 'help@funshare.co.kr';

/** 빌드 · 개발 서버가 주는 값. Vite 의 import.meta.env 와 같은 꼴이다. */
export interface ContactEnv {
  readonly VITE_CONTACT_API?: string;
  readonly DEV?: boolean;
}

export interface ContactDeps {
  env?: ContactEnv;
  post?: typeof fetch;
  open?: (url: string) => void;
}

/** 문의를 보낼 주소. 빌드 값이 있으면 그 주소, 개발 서버면 /api/contact, 둘 다 아니면 null 이다. */
export function contactEndpoint(env: ContactEnv): string | null {
  const api = env.VITE_CONTACT_API?.trim();
  if (api) return api;
  return env.DEV ? '/api/contact' : null;
}

/** 메일 앱을 여는 주소. 제목과 이름 · 이메일 · 내용을 채운다. 서버 메일과 같은 꼴이다. */
export function mailtoUrl(form: ContactForm): string {
  const subject = `[문의] ${form.type}`;
  const body = `성함: ${form.name}\n이메일: ${form.email}\n\n내용:\n${form.message}`;
  return `mailto:${HELP_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

/** 홈페이지 문의 화면과 같은 방식으로 메일 앱을 연다. */
function openMailApp(url: string) {
  window.location.href = url;
}

/** 문의를 보내고 결과를 답한다. 보낼 주소가 없으면 메일 앱을 열고 mailto 로 답한다. */
export async function sendContact(form: ContactForm, deps: ContactDeps = {}): Promise<ContactResult> {
  const { env = import.meta.env, post = fetch, open = openMailApp } = deps;
  const endpoint = contactEndpoint(env);
  if (endpoint === null) {
    open(mailtoUrl(form));
    return 'mailto';
  }
  try {
    const response = await post(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: form.name, email: form.email, subject: form.type, message: form.message }),
    });
    return response.ok ? 'success' : 'error';
  } catch (error) {
    console.error('Submission error:', error);
    return 'error';
  }
}

/** 보낸 뒤 양식에 남길 것. 실패하면 적은 글을 그대로 두어 다시 보낼 수 있게 한다. */
export function formAfterSend(form: ContactForm, result: ContactResult): ContactForm {
  return result === 'success' ? EMPTY_CONTACT_FORM : form;
}

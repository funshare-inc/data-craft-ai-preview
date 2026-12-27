export interface ContactForm {
  name: string;
  email: string;
  type: string;
  message: string;
}

export type ContactResult = 'success' | 'error';

export const EMPTY_CONTACT_FORM: ContactForm = { name: '', email: '', type: '비즈니스 도입 문의', message: '' };

/** 문의를 보내고 됐는지만 답한다. */
export async function sendContact(form: ContactForm, post: typeof fetch = fetch): Promise<ContactResult> {
  try {
    const response = await post('/api/contact', {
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

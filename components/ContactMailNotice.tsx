import React from 'react';
import type { Language } from '../App';

/** 메일 앱을 연 뒤의 안내. 적은 글은 그대로 두어 메일 앱에서 보낼 수 있게 한다. */
export const ContactMailNotice: React.FC<{ language: Language }> = ({ language }) => (
  <p role="status" className="text-emerald-400 text-sm text-center font-bold">
    {language === 'ko'
      ? '메일 앱을 열었어요. 메일에서 보내기를 눌러 주세요.'
      : 'We opened your mail app. Press Send in the email to finish.'}
  </p>
);

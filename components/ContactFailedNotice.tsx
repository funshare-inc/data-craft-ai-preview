import React from 'react';
import type { Language } from '../App';

const HELP_EMAIL = 'help@funshare.co.kr';

export const ContactFailedNotice: React.FC<{ language: Language }> = ({ language }) => {
  const link = <a href={`mailto:${HELP_EMAIL}`} className="underline">{HELP_EMAIL}</a>;
  return (
    <p role="alert" className="text-rose-400 text-sm text-center font-bold">
      {language === 'ko'
        ? <>문의를 보내지 못했습니다. 적은 내용은 그대로 있습니다. 다시 시도하거나 {link} 로 보내 주세요.</>
        : <>Your message was not sent. What you wrote is still here. Try again, or email {link}.</>}
    </p>
  );
};

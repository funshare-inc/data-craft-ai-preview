import type { Request, Response } from "express";
import nodemailer, { type SendMailOptions } from "nodemailer";

export type SendContactMail = (mail: SendMailOptions) => Promise<unknown>;

/** 메일을 보내는 함수. 보낼 곳의 설정이 하나라도 비었으면 보낼 수 없으므로 null 이다. */
export function contactMailer(env: NodeJS.ProcessEnv): SendContactMail | null {
  const { SMTP_HOST: host, SMTP_USER: user, SMTP_PASS: pass } = env;
  if (!host || !user || !pass) return null;
  const transporter = nodemailer.createTransport({
    host,
    port: Number(env.SMTP_PORT) || 587,
    secure: env.SMTP_SECURE === "true",
    auth: { user, pass },
  });
  return (mail) => transporter.sendMail(mail);
}

/** 로그에 남길 꼴. 메일 서버의 오류 글에는 보낸 사람의 주소가 실릴 수 있어 오류 코드만 남긴다. */
function mailErrorTag(error: unknown): string {
  const { code, responseCode } = (error ?? {}) as { code?: unknown; responseCode?: unknown };
  return [code, responseCode].filter((part) => part !== undefined).join(" ") || "UNKNOWN";
}

/**
 * 문의 양식 받기. 보내지 못했으면 성공으로 답하지 않는다(보낸 사람이 접수된 줄 안다).
 * 이름 · 메일 · 제목 · 본문은 서버 로그에 남기지 않는다.
 */
export function createContactHandler(mailer: () => SendContactMail | null) {
  return async (req: Request, res: Response) => {
    const { name, email, subject, message } = req.body;

    try {
      const send = mailer();
      if (!send) {
        console.error("SMTP settings are missing. The inquiry was not sent.");
        res.status(503).json({ success: false, code: "MAIL_NOT_CONFIGURED", message: "Mail is not configured" });
        return;
      }

      await send({
        from: { name: String(name ?? ""), address: String(email ?? "") },
        to: "help@funshare.co.kr",
        subject: `[문의] ${subject}`,
        text: `성함: ${name}\n이메일: ${email}\n\n내용:\n${message}`,
        html: `
          <h3>새로운 문의가 접수되었습니다.</h3>
          <p><strong>성함:</strong> ${name}</p>
          <p><strong>이메일:</strong> ${email}</p>
          <p><strong>제목:</strong> ${subject}</p>
          <br/>
          <p><strong>내용:</strong></p>
          <p>${message.replace(/\n/g, "<br/>")}</p>
        `,
      });
      res.json({ success: true, message: "Email sent successfully" });
    } catch (error) {
      console.error("Error sending email:", mailErrorTag(error));
      res.status(500).json({ success: false, message: "Failed to send email" });
    }
  };
}

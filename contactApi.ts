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

/** 문의 양식 받기. 보내지 못했으면 성공으로 답하지 않는다(보낸 사람이 접수된 줄 안다). */
export function createContactHandler(mailer: () => SendContactMail | null) {
  return async (req: Request, res: Response) => {
    const { name, email, subject, message } = req.body;

    console.log("Received contact form submission:", { name, email, subject, message });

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
      console.error("Error sending email:", error);
      res.status(500).json({ success: false, message: "Failed to send email" });
    }
  };
}

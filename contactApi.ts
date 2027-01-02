import type { Request, Response } from "express";
import nodemailer, { type SendMailOptions } from "nodemailer";

export type SendContactMail = (mail: SendMailOptions) => Promise<unknown>;

/** 문의를 받는 주소. 보낸 사람 주소의 대신으로도 쓴다(메일 계정이 주소 꼴이 아닐 때). */
const HELP_ADDRESS = "help@funshare.co.kr";

const FIELDS = ["name", "email", "subject", "message"] as const;
type Field = (typeof FIELDS)[number];
type Inquiry = Record<Field, string>;

/** 글자 수 상한. 앞뒤 빈칸을 뗀 뒤에 잰다. */
const LIMITS: Record<Field, number> = { name: 100, email: 254, subject: 200, message: 5000 };

/** 메일 주소 한 개의 꼴: 공백 · 쉼표 · 꺾쇠 없이 @ 하나. */
const ADDRESS = /^[^\s@,<>]+@[^\s@,<>]+$/;

/** 줄바꿈과 제어 글자. 이름 · 메일 · 제목에는 없어야 한다(본문은 줄바꿈을 쓴다). */
const CONTROL = /[\x00-\x1f\x7f]/;

/**
 * 메일을 보내는 함수. 보낼 곳의 설정이 하나라도 비었으면 보낼 수 없으므로 null 이다.
 * 보낸 사람은 메일 계정 주소로 고정한다. 문의한 사람은 답장 주소(replyTo)로 넘어온다.
 */
export function contactMailer(env: NodeJS.ProcessEnv): SendContactMail | null {
  const { SMTP_HOST: host, SMTP_USER: user, SMTP_PASS: pass } = env;
  if (!host || !user || !pass) return null;
  const secure = env.SMTP_SECURE === "true";
  const transporter = nodemailer.createTransport({
    host,
    port: Number(env.SMTP_PORT) || 587,
    secure,
    auth: { user, pass },
    // 암호화를 꼭 올리게 한다. 서버가 알리지 않으면 발송을 실패로 답하고 평문으로 보내지 않는다.
    ...(secure ? {} : { requireTLS: true }),
  });
  const from = { name: "DataCraft 문의", address: ADDRESS.test(user) ? user : HELP_ADDRESS };
  return (mail) => transporter.sendMail({ ...mail, from });
}

/** 로그에 남길 꼴. 메일 서버의 오류 글에는 보낸 사람의 주소가 실릴 수 있어 오류 코드만 남긴다. */
function mailErrorTag(error: unknown): string {
  const { code, responseCode } = (error ?? {}) as { code?: unknown; responseCode?: unknown };
  return [code, responseCode].filter((part) => part !== undefined).join(" ") || "UNKNOWN";
}

/** 문의 글을 읽는다. 빠졌거나 글이 아니거나 비었거나 상한을 넘거나 꼴이 틀리면 null 이다. */
function readInquiry(body: unknown): Inquiry | null {
  if (typeof body !== "object" || body === null) return null;
  const values = {} as Inquiry;
  for (const field of FIELDS) {
    const raw = (body as Record<string, unknown>)[field];
    if (typeof raw !== "string") return null;
    const value = raw.trim();
    if (!value || value.length > LIMITS[field]) return null;
    if (field !== "message" && CONTROL.test(value)) return null;
    values[field] = value;
  }
  if (!ADDRESS.test(values.email)) return null;
  return values;
}

/** HTML 본문에 넣는 값을 글자 그대로 보이게 한다. */
function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * 이 IP 가 [windowMs] 동안 [limit] 번을 넘지 않게 하는 문지기. 지난 기록은 그때그때 지우고,
 * 기억하는 IP 수는 [maxKeys] 에서 멈춘다(가장 먼저 든 것부터 버린다). 시각은 인자로 받아 시험할 수 있게 한다.
 */
export function createRateLimit({ limit, windowMs, maxKeys }: { limit: number; windowMs: number; maxKeys: number }) {
  const hits = new Map<string, number[]>();
  return (key: string, now: number): { allowed: true } | { allowed: false; retryAfterSec: number } => {
    const recent = (hits.get(key) ?? []).filter((at) => now - at < windowMs);
    if (recent.length >= limit) {
      hits.set(key, recent);
      return { allowed: false, retryAfterSec: Math.ceil((recent[0] + windowMs - now) / 1000) };
    }
    recent.push(now);
    hits.delete(key);
    hits.set(key, recent);
    if (hits.size > maxKeys) {
      const oldest = hits.keys().next();
      if (!oldest.done) hits.delete(oldest.value);
    }
    return { allowed: true };
  };
}

/**
 * 문의 양식 받기. 보내지 못했으면 성공으로 답하지 않는다(보낸 사람이 접수된 줄 안다).
 * 이름 · 메일 · 제목 · 본문은 서버 로그에 남기지 않는다.
 */
export function createContactHandler(mailer: () => SendContactMail | null) {
  // 프록시 뒤에 두지 않으므로 소켓의 주소(req.ip)를 센다. 보낸 쪽이 넣는 X-Forwarded-For 는 믿지 않는다.
  // 거절된 요청(400)도 횟수에 든다.
  const limit = createRateLimit({ limit: 5, windowMs: 10 * 60 * 1000, maxKeys: 10_000 });

  return async (req: Request, res: Response) => {
    const verdict = limit(req.ip ?? "unknown", Date.now());
    // 이 저장소의 타입 검사는 느슨해(strict 아님) `!` 로는 갈래가 좁혀지지 않는다.
    if (verdict.allowed === false) {
      res.setHeader("Retry-After", String(verdict.retryAfterSec));
      res.status(429).json({ success: false, code: "TOO_MANY_REQUESTS", message: "Too many inquiries. Try again later." });
      return;
    }

    const inquiry = readInquiry(req.body);
    if (!inquiry) {
      res.status(400).json({ success: false, code: "INVALID_INPUT", message: "Invalid inquiry input" });
      return;
    }
    const { name, email, subject, message } = inquiry;

    try {
      const send = mailer();
      if (!send) {
        console.error("SMTP settings are missing. The inquiry was not sent.");
        res.status(503).json({ success: false, code: "MAIL_NOT_CONFIGURED", message: "Mail is not configured" });
        return;
      }

      await send({
        replyTo: { name, address: email },
        to: HELP_ADDRESS,
        subject: `[문의] ${subject}`,
        text: `성함: ${name}\n이메일: ${email}\n\n내용:\n${message}`,
        html: `
          <h3>새로운 문의가 접수되었습니다.</h3>
          <p><strong>성함:</strong> ${escapeHtml(name)}</p>
          <p><strong>이메일:</strong> ${escapeHtml(email)}</p>
          <p><strong>제목:</strong> ${escapeHtml(subject)}</p>
          <br/>
          <p><strong>내용:</strong></p>
          <p>${escapeHtml(message).replace(/\n/g, "<br/>")}</p>
        `,
      });
      res.json({ success: true, message: "Email sent successfully" });
    } catch (error) {
      console.error("Error sending email:", mailErrorTag(error));
      res.status(500).json({ success: false, message: "Failed to send email" });
    }
  };
}

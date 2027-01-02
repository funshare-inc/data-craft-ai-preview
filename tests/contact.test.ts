import { inspect } from 'node:util'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import type { Request, Response } from 'express'
import nodemailer from 'nodemailer'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ContactFailedNotice } from '../components/ContactFailedNotice'
import { ContactMailNotice } from '../components/ContactMailNotice'
import { contactEndpoint, EMPTY_CONTACT_FORM, formAfterSend, mailtoUrl, sendContact } from '../components/contactForm'
import { contactMailer, createContactHandler, createRateLimit } from '../contactApi'

const sendMail = vi.hoisted(() => vi.fn())
vi.mock('nodemailer', () => ({ default: { createTransport: vi.fn(() => ({ sendMail })) } }))

const ENV = { SMTP_HOST: 'smtp.example.com', SMTP_USER: 'sender@example.com', SMTP_PASS: 'pw' }
const BODY = { name: '김문의', email: 'a@example.com', subject: '기타', message: '첫 줄\n둘째 줄' }

/** 받은 답을 적어 두는 자리 */
function fakeResponse() {
  const answer = { status: 200, body: undefined as unknown, headers: {} as Record<string, string> }
  const res = {
    status(code: number) { answer.status = code; return res },
    setHeader(name: string, value: string) { answer.headers[name] = value; return res },
    json(body: unknown) { answer.body = body; return res },
  }
  return { answer, res }
}

/** 한 핸들러에 요청 하나를 넣고 받은 답을 돌려준다. 같은 핸들러를 여러 번 쓰면 횟수가 이어서 센다. */
async function submit(handler: ReturnType<typeof createContactHandler>, body: unknown, ip: string) {
  const { answer, res } = fakeResponse()
  await handler({ body, ip } as unknown as Request, res as unknown as Response)
  return answer
}

/** 새 핸들러(새 횟수)로 한 번 부른다. */
function ask(env: Record<string, string>, body: unknown = BODY, ip = '203.0.113.1') {
  return submit(createContactHandler(() => contactMailer(env)), body, ip)
}

beforeEach(() => {
  sendMail.mockReset().mockResolvedValue(undefined)
  vi.mocked(nodemailer.createTransport).mockClear()
  vi.spyOn(console, 'log').mockImplementation(() => undefined)
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
})
afterEach(() => { vi.mocked(console.log).mockRestore(); vi.mocked(console.error).mockRestore() })

describe('문의 받기', () => {
  it.each(['SMTP_HOST', 'SMTP_USER', 'SMTP_PASS'])('%s 가 없으면 보내지 않고 503 으로 실패를 알린다', async (key) => {
    const answer = await ask({ ...ENV, [key]: '' })
    expect(answer.status).toBe(503)
    expect(answer.body).toMatchObject({ success: false, code: 'MAIL_NOT_CONFIGURED' })
    expect(nodemailer.createTransport).not.toHaveBeenCalled()
    expect(sendMail).not.toHaveBeenCalled()
  })

  it('설정이 있으면 한 번 보내고 성공을 알린다', async () => {
    const answer = await ask(ENV)
    expect(answer).toEqual({ status: 200, body: { success: true, message: 'Email sent successfully' }, headers: {} })
    expect(sendMail).toHaveBeenCalledTimes(1)
    expect(sendMail.mock.calls[0][0]).toMatchObject({ to: 'help@funshare.co.kr', subject: '[문의] 기타' })
  })

  it('보낸 사람은 우리 메일 계정으로 고정하고, 답장 주소는 문의한 사람이다', async () => {
    await ask(ENV)
    expect(sendMail.mock.calls[0][0]).toMatchObject({
      from: { name: 'DataCraft 문의', address: 'sender@example.com' },
      replyTo: { name: '김문의', address: 'a@example.com' },
    })
  })

  it('메일 계정이 메일 주소 꼴이 아니면 받는 주소를 보낸 사람으로 쓴다', async () => {
    await ask({ ...ENV, SMTP_USER: 'sender' })
    expect(sendMail.mock.calls[0][0].from).toEqual({ name: 'DataCraft 문의', address: 'help@funshare.co.kr' })
  })

  it('암호화를 꼭 올린다: SMTP_SECURE 가 true 가 아니면 requireTLS 를 켜고, true 면 처음부터 암호화다', async () => {
    await ask(ENV)
    expect(vi.mocked(nodemailer.createTransport).mock.calls[0][0]).toMatchObject({ requireTLS: true })
    vi.mocked(nodemailer.createTransport).mockClear()
    await ask({ ...ENV, SMTP_SECURE: 'true' })
    const options = vi.mocked(nodemailer.createTransport).mock.calls[0][0]
    expect(options).toMatchObject({ secure: true })
    expect(options).not.toHaveProperty('requireTLS')
  })

  it('HTML 본문은 꺾쇠와 따옴표를 글자로 보이고, 본문 줄바꿈만 줄바꿈 태그가 된다', async () => {
    await ask(ENV, { ...BODY, name: '<b>김</b>', message: '<img src=x onerror="alert(1)">\n둘째' })
    const mail = sendMail.mock.calls[0][0]
    expect(mail.html).toContain('&lt;b&gt;김&lt;/b&gt;')
    expect(mail.html).toContain('&lt;img src=x onerror=&quot;alert(1)&quot;&gt;<br/>둘째')
    expect(mail.html).not.toContain('<img')
    expect(mail.text).toContain('<b>김</b>')
  })

  it('글자 상한 안쪽은 받고, 빈칸을 뗀 뒤에 본다', async () => {
    expect((await ask(ENV, { ...BODY, name: '가'.repeat(100), message: 'a'.repeat(5000) })).status).toBe(200)
    expect((await ask(ENV, { ...BODY, name: '  김문의  ' })).status).toBe(200)
    expect(sendMail.mock.calls[1][0].replyTo).toEqual({ name: '김문의', address: 'a@example.com' })
  })

  it.each([
    ['본문이 없음', undefined],
    ['이름이 없음', { ...BODY, name: undefined }],
    ['이름이 빈칸뿐', { ...BODY, name: '   ' }],
    ['이름이 글이 아님', { ...BODY, name: 3 }],
    ['이름이 상한을 넘음', { ...BODY, name: '가'.repeat(101) }],
    ['메일 꼴이 아님', { ...BODY, email: 'a@example.com, b@example.com' }],
    ['메일에 공백', { ...BODY, email: 'a b@example.com' }],
    ['메일에 꺾쇠', { ...BODY, email: '<a@example.com>' }],
    ['제목에 줄바꿈', { ...BODY, subject: '기타\nBcc: x@example.com' }],
    ['본문이 빈칸뿐', { ...BODY, message: '  ' }],
    ['본문이 상한을 넘음', { ...BODY, message: 'a'.repeat(5001) }],
  ])('%s 면 보내지 않고 400 이다', async (_label, body) => {
    // ask 는 본문이 없을 때 기본 본문을 넣으므로 핸들러를 직접 부른다
    const answer = await submit(createContactHandler(() => contactMailer(ENV)), body, '203.0.113.1')
    expect(answer.status).toBe(400)
    expect(answer.body).toMatchObject({ success: false, code: 'INVALID_INPUT' })
    expect(sendMail).not.toHaveBeenCalled()
  })

  it('보내다 실패하면 500 이다', async () => {
    sendMail.mockRejectedValue(new Error('down'))
    expect(await ask(ENV)).toEqual({ status: 500, body: { success: false, message: 'Failed to send email' }, headers: {} })
  })

  it('보냈거나 실패했거나 설정이 없거나, 이름 · 메일 · 제목 · 본문이 로그에 남지 않는다', async () => {
    await ask(ENV)
    sendMail.mockRejectedValue(Object.assign(new Error('550 <a@example.com> rejected'), { code: 'EENVELOPE', responseCode: 550 }))
    await ask(ENV)
    await ask({ ...ENV, SMTP_HOST: '' })
    const logged = [...vi.mocked(console.log).mock.calls, ...vi.mocked(console.error).mock.calls].map((args) => inspect(args)).join('\n')
    for (const secret of ['김문의', 'a@example.com', '기타', '첫 줄']) expect(logged).not.toContain(secret)
    expect(logged).toContain('EENVELOPE 550')
  })

  it('코드가 없는 오류는 UNKNOWN 으로만 남긴다', async () => {
    sendMail.mockRejectedValue(new Error('a@example.com'))
    await ask(ENV)
    expect(vi.mocked(console.error).mock.calls).toEqual([['Error sending email:', 'UNKNOWN']])
  })
})

describe('횟수 제한', () => {
  const IP = '203.0.113.7'
  afterEach(() => { vi.useRealTimers() })

  it('시각을 인자로 받아 창 안에서만 센다 · 거절 뒤 남은 시간을 초로 알린다', () => {
    const limit = createRateLimit({ limit: 2, windowMs: 1000, maxKeys: 10 })
    expect(limit('a', 0)).toEqual({ allowed: true })
    expect(limit('a', 100)).toEqual({ allowed: true })
    expect(limit('a', 200)).toEqual({ allowed: false, retryAfterSec: 1 })
    expect(limit('a', 1000)).toEqual({ allowed: true })
    expect(limit('b', 200)).toEqual({ allowed: true })
  })

  it('기억하는 IP 수는 상한에서 멈춘다(가장 먼저 든 것부터 버린다)', () => {
    const limit = createRateLimit({ limit: 1, windowMs: 1000, maxKeys: 2 })
    limit('x', 0)
    limit('y', 0)
    limit('z', 0)
    expect(limit('x', 1)).toEqual({ allowed: true })
  })

  it('IP 마다 10분에 다섯 번까지 받고, 여섯 번째는 429 와 Retry-After 를 준다', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2027-01-02T00:00:00Z'))
    const handler = createContactHandler(() => contactMailer(ENV))
    for (let i = 0; i < 5; i++) expect((await submit(handler, BODY, IP)).status).toBe(200)
    const sixth = await submit(handler, BODY, IP)
    expect(sixth.status).toBe(429)
    expect(sixth.body).toMatchObject({ success: false, code: 'TOO_MANY_REQUESTS' })
    expect(sixth.headers['Retry-After']).toBe('600')
    expect(sendMail).toHaveBeenCalledTimes(5)
  })

  it('시간이 지나면 다시 받고, 다른 IP 는 따로 센다', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2027-01-02T00:00:00Z'))
    const handler = createContactHandler(() => contactMailer(ENV))
    for (let i = 0; i < 5; i++) await submit(handler, BODY, IP)
    expect((await submit(handler, BODY, IP)).status).toBe(429)
    expect((await submit(handler, BODY, '198.51.100.2')).status).toBe(200)
    vi.setSystemTime(new Date('2027-01-02T00:10:01Z'))
    expect((await submit(handler, BODY, IP)).status).toBe(200)
  })

  it('거절된 요청(400)도 횟수에 든다', async () => {
    const handler = createContactHandler(() => contactMailer(ENV))
    for (let i = 0; i < 5; i++) expect((await submit(handler, {}, IP)).status).toBe(400)
    expect((await submit(handler, BODY, IP)).status).toBe(429)
    expect(sendMail).not.toHaveBeenCalled()
  })
})

describe('문의 화면', () => {
  const form = { name: '김문의', email: 'a@example.com', type: '기타', message: '적은 글' }
  const BUILD_WITH_SERVER = { VITE_CONTACT_API: 'https://api.example.com/api/contact', DEV: false }
  const BUILD_NO_SERVER = { DEV: false }
  const DEV_SERVER = { DEV: true }

  it('보낼 주소: 빌드 값이 있으면 그 주소, 개발 서버면 /api/contact, 둘 다 아니면 없다', () => {
    expect(contactEndpoint(BUILD_WITH_SERVER)).toBe('https://api.example.com/api/contact')
    expect(contactEndpoint({ VITE_CONTACT_API: 'https://api.example.com/api/contact', DEV: true })).toBe('https://api.example.com/api/contact')
    expect(contactEndpoint(DEV_SERVER)).toBe('/api/contact')
    expect(contactEndpoint(BUILD_NO_SERVER)).toBeNull()
  })

  it.each([[''], ['   '], [undefined]])('빌드 값 %j 은 서버 주소가 아니다', (value) => {
    expect(contactEndpoint({ VITE_CONTACT_API: value, DEV: false })).toBeNull()
  })

  it('서버가 실패라고 하거나 닿지 않으면 실패이고, 적은 내용을 지우지 않는다', async () => {
    const refused = vi.fn().mockResolvedValue({ ok: false })
    const offline = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'))
    const open = vi.fn()
    expect(await sendContact(form, { env: BUILD_WITH_SERVER, post: refused, open })).toBe('error')
    expect(await sendContact(form, { env: BUILD_WITH_SERVER, post: offline, open })).toBe('error')
    expect(formAfterSend(form, 'error')).toEqual(form)
    expect(open).not.toHaveBeenCalled()
  })

  it('보냈으면 빈 양식으로 돌아간다', async () => {
    const sent = vi.fn().mockResolvedValue({ ok: true })
    expect(await sendContact(form, { env: DEV_SERVER, post: sent, open: vi.fn() })).toBe('success')
    expect(sent.mock.calls[0][0]).toBe('/api/contact')
    expect(JSON.parse(sent.mock.calls[0][1].body)).toEqual({ name: '김문의', email: 'a@example.com', subject: '기타', message: '적은 글' })
    expect(formAfterSend(form, 'success')).toEqual(EMPTY_CONTACT_FORM)
  })

  it('빌드 값에 서버 주소가 있으면 그 주소로 지금처럼 보낸다', async () => {
    const sent = vi.fn().mockResolvedValue({ ok: true })
    const open = vi.fn()
    expect(await sendContact(form, { env: BUILD_WITH_SERVER, post: sent, open })).toBe('success')
    expect(sent.mock.calls[0][0]).toBe('https://api.example.com/api/contact')
    expect(open).not.toHaveBeenCalled()
  })

  it('서버 주소가 없으면 보내지 않고 메일 앱을 열며, 적은 내용을 지우지 않는다', async () => {
    const post = vi.fn()
    const open = vi.fn()
    const result = await sendContact(form, { env: BUILD_NO_SERVER, post, open })
    expect(result).toBe('mailto')
    expect(post).not.toHaveBeenCalled()
    expect(open).toHaveBeenCalledTimes(1)
    expect(formAfterSend(form, result)).toEqual(form)
  })

  it('메일 앱 주소에 받는 곳 · 제목 · 이름 · 이메일 · 내용이 채워진다', () => {
    const url = new URL(mailtoUrl(form))
    expect(url.protocol).toBe('mailto:')
    expect(url.pathname).toBe('help@funshare.co.kr')
    expect(url.searchParams.get('subject')).toBe('[문의] 기타')
    expect(url.searchParams.get('body')).toBe('성함: 김문의\n이메일: a@example.com\n\n내용:\n적은 글')
  })

  it.each([['ko', '메일 앱을 열었어요. 메일에서 보내기를 눌러 주세요.'], ['en', 'We opened your mail app. Press Send in the email to finish.']] as const)('%s 메일 앱 안내 글이 있다', (language, words) => {
    expect(renderToStaticMarkup(createElement(ContactMailNotice, { language }))).toContain(words)
  })

  it.each([['ko', '다시 시도하거나'], ['en', 'Try again, or email']] as const)('%s 실패 글에 다시 시도와 메일 주소가 있다', (language, words) => {
    const html = renderToStaticMarkup(createElement(ContactFailedNotice, { language }))
    expect(html).toContain(words)
    expect(html).toContain('href="mailto:help@funshare.co.kr"')
  })
})

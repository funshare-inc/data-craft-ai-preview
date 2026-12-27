import { inspect } from 'node:util'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import type { Request, Response } from 'express'
import nodemailer from 'nodemailer'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ContactFailedNotice } from '../components/ContactFailedNotice'
import { EMPTY_CONTACT_FORM, formAfterSend, sendContact } from '../components/contactForm'
import { contactMailer, createContactHandler } from '../contactApi'

const sendMail = vi.hoisted(() => vi.fn())
vi.mock('nodemailer', () => ({ default: { createTransport: vi.fn(() => ({ sendMail })) } }))

const ENV = { SMTP_HOST: 'smtp.example.com', SMTP_USER: 'sender', SMTP_PASS: 'pw' }
const BODY = { name: '김문의', email: 'a@example.com', subject: '기타', message: '첫 줄\n둘째 줄' }

/** 받은 답을 적어 두는 자리 */
async function ask(env: Record<string, string>) {
  const answer = { status: 200, body: undefined as unknown }
  const res = {
    status(code: number) { answer.status = code; return res },
    json(body: unknown) { answer.body = body; return res },
  }
  await createContactHandler(() => contactMailer(env))({ body: BODY } as Request, res as unknown as Response)
  return answer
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
    expect(answer).toEqual({ status: 200, body: { success: true, message: 'Email sent successfully' } })
    expect(sendMail).toHaveBeenCalledTimes(1)
    expect(sendMail.mock.calls[0][0]).toMatchObject({
      from: { name: '김문의', address: 'a@example.com' }, to: 'help@funshare.co.kr', subject: '[문의] 기타',
    })
  })

  it('보내다 실패하면 500 이다', async () => {
    sendMail.mockRejectedValue(new Error('down'))
    expect(await ask(ENV)).toEqual({ status: 500, body: { success: false, message: 'Failed to send email' } })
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

describe('문의 화면', () => {
  const form = { name: '김문의', email: 'a@example.com', type: '기타', message: '적은 글' }

  it('서버가 실패라고 하거나 닿지 않으면 실패이고, 적은 내용을 지우지 않는다', async () => {
    const refused = vi.fn().mockResolvedValue({ ok: false })
    const offline = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'))
    expect(await sendContact(form, refused)).toBe('error')
    expect(await sendContact(form, offline)).toBe('error')
    expect(formAfterSend(form, 'error')).toEqual(form)
  })

  it('보냈으면 빈 양식으로 돌아간다', async () => {
    const sent = vi.fn().mockResolvedValue({ ok: true })
    expect(await sendContact(form, sent)).toBe('success')
    expect(JSON.parse(sent.mock.calls[0][1].body)).toEqual({ name: '김문의', email: 'a@example.com', subject: '기타', message: '적은 글' })
    expect(formAfterSend(form, 'success')).toEqual(EMPTY_CONTACT_FORM)
  })

  it.each([['ko', '다시 시도하거나'], ['en', 'Try again, or email']] as const)('%s 실패 글에 다시 시도와 메일 주소가 있다', (language, words) => {
    const html = renderToStaticMarkup(createElement(ContactFailedNotice, { language }))
    expect(html).toContain(words)
    expect(html).toContain('href="mailto:help@funshare.co.kr"')
  })
})

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { AddressInfo } from 'node:net'
import type { Server } from 'node:http'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp } from '../serverApp'

const HTML = '<!doctype html><title>DataCraft</title>'
const JS = 'console.log("app")'
const BASE = '/data-craft-ai-preview'

const sendMail = vi.fn().mockResolvedValue(undefined)
let configured = true
let dir: string
let server: Server
let origin: string

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'dc-ai-dist-'))
  mkdirSync(join(dir, 'assets'))
  writeFileSync(join(dir, 'index.html'), HTML)
  writeFileSync(join(dir, 'assets', 'app.js'), JS)
  const app = createApp({ mailer: () => (configured ? sendMail : null), staticDir: dir })
  server = await new Promise<Server>((resolve) => {
    const listening = app.listen(0, '127.0.0.1', () => resolve(listening))
  })
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})

afterAll(() => {
  server.closeAllConnections()
  server.close()
  rmSync(dir, { recursive: true, force: true })
})

beforeEach(() => {
  configured = true
  sendMail.mockClear()
})

function contact(body: unknown) {
  return fetch(`${origin}/api/contact`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

describe('운영 서버의 화면 길', () => {
  it.each(['/', '/company', '/pricing/plans', `${BASE}/`, `${BASE}/contact`])('%s 는 화면(index.html)을 준다', async (path) => {
    const response = await fetch(origin + path)
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toContain('text/html')
    expect(await response.text()).toBe(HTML)
  })
})

describe('운영 서버의 파일', () => {
  it('앞 주소 없이 dist 의 파일을 준다', async () => {
    const response = await fetch(`${origin}/assets/app.js`)
    expect(response.status).toBe(200)
    expect(await response.text()).toBe(JS)
  })

  it('빌드의 앞 주소(/data-craft-ai-preview/) 아래 파일도 준다', async () => {
    const response = await fetch(`${origin}${BASE}/assets/app.js`)
    expect(response.status).toBe(200)
    expect(await response.text()).toBe(JS)
  })

  it.each([`${BASE}/assets/missing.js`, '/assets/missing.css', '/favicon.ico'])('%s 는 없으면 화면 대신 404 다', async (path) => {
    const response = await fetch(origin + path)
    expect(response.status).toBe(404)
    expect(await response.text()).not.toContain('DataCraft')
  })
})

describe('운영 서버의 문의 길', () => {
  const body = { name: '김문의', email: 'a@example.com', subject: '기타', message: '첫 줄\n둘째 줄' }

  it('설정이 있으면 메일을 보내고 성공을 알린다', async () => {
    const response = await contact(body)
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ success: true, message: 'Email sent successfully' })
    expect(sendMail).toHaveBeenCalledTimes(1)
    expect(sendMail.mock.calls[0][0]).toMatchObject({ to: 'help@funshare.co.kr', subject: '[문의] 기타' })
  })

  it('설정이 없으면 보내지 않고 503 으로 실패를 알린다', async () => {
    configured = false
    const response = await contact(body)
    expect(response.status).toBe(503)
    expect(await response.json()).toMatchObject({ success: false, code: 'MAIL_NOT_CONFIGURED' })
    expect(sendMail).not.toHaveBeenCalled()
  })

  it('본문이 없거나 꼴이 틀리면 400 으로 답하고 보내지 않는다', async () => {
    const empty = await fetch(`${origin}/api/contact`, { method: 'POST' })
    expect(empty.status).toBe(400)
    expect(await empty.json()).toMatchObject({ success: false, code: 'INVALID_INPUT' })
    const badMail = await contact({ ...body, email: 'not-an-email' })
    expect(badMail.status).toBe(400)
    expect(sendMail).not.toHaveBeenCalled()
  })
})

describe('개발 미들웨어가 있을 때', () => {
  it('화면과 파일을 미들웨어가 주고, 문의 길은 그대로 답한다', async () => {
    const dev = createApp({
      mailer: () => sendMail,
      staticDir: dir,
      devMiddleware: (_req, res) => { res.setHeader('content-type', 'text/plain'); res.end('from-dev') },
    })
    const listening = await new Promise<Server>((resolve) => {
      const started = dev.listen(0, '127.0.0.1', () => resolve(started))
    })
    try {
      const devOrigin = `http://127.0.0.1:${(listening.address() as AddressInfo).port}`
      expect(await (await fetch(`${devOrigin}/anything`)).text()).toBe('from-dev')
      const response = await fetch(`${devOrigin}/api/contact`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'a', email: 'a@example.com', subject: '기타', message: 'b' }),
      })
      expect(response.status).toBe(200)
    } finally {
      listening.closeAllConnections()
      listening.close()
    }
  })
})

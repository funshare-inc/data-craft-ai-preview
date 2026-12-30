// @vitest-environment jsdom
// 화면 흐름: 메뉴로 네 화면을 오가기 · 첫 화면의 저절로 넘어가는 탭 · 언어 바꾸기 · 문의 보내기(성공 · 실패 · 받을 서버 없음).
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../App'

const HOME = /하나의 지능형 통합 플랫폼으로/
const post = vi.fn()

beforeEach(() => {
  post.mockReset().mockResolvedValue({ ok: true })
  vi.stubGlobal('fetch', post)
  vi.stubGlobal('scrollTo', vi.fn())
  vi.stubGlobal('alert', vi.fn())
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
  // 기계에 있는 환경 값에 기대지 않는다. 개발 서버와 같은 모습(받을 서버 /api/contact)이 기본이다
  vi.stubEnv('VITE_CONTACT_API', '')
  vi.stubEnv('DEV', true)
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

const heading = () => screen.getByRole('heading', { level: 1 }).textContent
const menu = () => within(screen.getByRole('navigation'))
const go = (name: string) => fireEvent.click(menu().getByRole('button', { name }))

describe('메뉴', () => {
  it('처음에는 서비스 소개이고, 메뉴를 누르면 그 화면만 보이며 맨 위로 올라간다', () => {
    render(<App />)
    expect(heading()).toMatch(HOME)
    vi.mocked(window.scrollTo).mockClear()

    go('회사소개')
    expect(heading()).toMatch(/데이터의 가치를 넘어/)
    expect(window.scrollTo).toHaveBeenLastCalledWith(0, 0)
    go('가격')
    expect(heading()).toMatch(/비즈니스 규모에 맞는 최적의 플랜/)
    go('문의하기')
    expect(heading()).toMatch(/전문가에게 문의하세요/)
    go('서비스 소개')
    expect(heading()).toMatch(HOME)
    expect(window.scrollTo).toHaveBeenCalledTimes(4)
  })

  it('첫 화면의 시작 단추는 가격으로 간다', () => {
    render(<App />)
    fireEvent.click(within(screen.getByRole('main')).getAllByRole('button', { name: '지금 시작하기' })[0])
    expect(heading()).toMatch(/비즈니스 규모에 맞는 최적의 플랜/)
  })

  it('지금 화면의 메뉴만 표시된다', () => {
    render(<App />)
    go('가격')
    const marked = menu().getAllByRole('button').filter((button) => button.className.includes('underline')).map((button) => button.textContent)
    expect(marked).toEqual(['가격'])
  })
})

describe('첫 화면의 데이터 보기 소개', () => {
  /** 켜져 있는 탭의 이름 */
  const shown = () => {
    const bar = screen.getByText('그리드').closest('button')!.parentElement!
    return Array.from(bar.querySelectorAll('button')).filter((tab) => tab.className.includes('text-indigo-600')).map((tab) => tab.textContent)
  }
  const pass = (ms: number) => act(() => { vi.advanceTimersByTime(ms) })

  // 타이머가 멈춰 있는 동안 탭이 탭을 다시 넘기면 이 시험은 끝나지 않는다(그리는 일이 스스로를 다시 부른다)
  it('그리드에서 시작해, 때가 될 때마다 탭이 하나씩만 넘어간다', () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
    render(<App />)
    expect(shown()).toEqual(['그리드'])
    pass(5_800)
    expect(shown()).toEqual(['그리드'])
    pass(100)
    expect(shown()).toEqual(['칸반'])
    pass(3_900)
    expect(shown()).toEqual(['칸반'])
    pass(100)
    expect(shown()).toEqual(['간트'])
  })
})

describe('언어', () => {
  it('영어를 고르면 메뉴와 화면이 함께 바뀌고, 화면을 옮겨도 남으며, 다시 한국어로 돌아온다', () => {
    render(<App />)
    go('가격')
    fireEvent.click(menu().getAllByRole('button', { name: 'EN' })[0])
    expect(heading()).toMatch(/Optimal Plan for Your Scale/)
    go('Contact')
    expect(heading()).toMatch(/Contact Our Experts/)
    fireEvent.click(menu().getAllByRole('button', { name: 'KO' })[0])
    expect(heading()).toMatch(/전문가에게 문의하세요/)
    expect(menu().getByRole('button', { name: '문의하기' })).toBeTruthy()
  })
})

describe('문의', () => {
  const form = () => document.querySelector('form') as HTMLFormElement
  const inputs = () => ({
    name: form().querySelector('input[type="text"]') as HTMLInputElement,
    email: form().querySelector('input[type="email"]') as HTMLInputElement,
    type: form().querySelector('select') as HTMLSelectElement,
    message: form().querySelector('textarea') as HTMLTextAreaElement,
  })
  const open = () => {
    render(<App />)
    go('문의하기')
  }
  const fill = () => {
    fireEvent.change(inputs().name, { target: { value: '김문의' } })
    fireEvent.change(inputs().email, { target: { value: 'a@example.com' } })
    fireEvent.change(inputs().type, { target: { value: '기타' } })
    fireEvent.change(inputs().message, { target: { value: '적은 글' } })
  }
  const send = (name = '메시지 전송하기') => fireEvent.click(screen.getByRole('button', { name }))

  it('보내는 동안 단추가 꺼져 있고, 받았다는 답이 오면 접수 글이 보인다. 새로 쓰면 빈 양식이다', async () => {
    let answer!: (value: { ok: boolean }) => void
    post.mockImplementation(() => new Promise((resolve) => { answer = resolve }))
    open()
    fill()
    send()
    const sending = screen.getByRole('button', { name: '전송 중...' }) as HTMLButtonElement
    expect(sending.disabled).toBe(true)
    fireEvent.click(sending)
    expect(post).toHaveBeenCalledTimes(1)
    expect(post.mock.calls[0][0]).toBe('/api/contact')
    expect(JSON.parse(post.mock.calls[0][1].body)).toEqual({ name: '김문의', email: 'a@example.com', subject: '기타', message: '적은 글' })

    await act(async () => answer({ ok: true }))
    expect(screen.getByText('문의가 성공적으로 접수되었습니다')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '새로운 문의하기' }))
    expect(inputs().message.value).toBe('')
  })

  it('서버가 받지 못하면 실패 글이 보이고 적은 글이 남아, 다시 보내면 접수된다', async () => {
    post.mockResolvedValueOnce({ ok: false })
    open()
    fill()
    send()
    await waitFor(() => expect(screen.getByRole('button', { name: '다시 시도하기' })).toBeTruthy())
    expect(screen.queryByText('문의가 성공적으로 접수되었습니다')).toBeNull()
    expect(inputs().message.value).toBe('적은 글')

    send('다시 시도하기')
    await waitFor(() => expect(screen.getByText('문의가 성공적으로 접수되었습니다')).toBeTruthy())
    expect(post).toHaveBeenCalledTimes(2)
  })

  it('받을 서버가 없는 배포에서는 보내지 않고 메일 앱을 열었다고 알리며, 적은 글이 남는다', async () => {
    vi.stubEnv('DEV', false)
    vi.spyOn(console, 'error').mockImplementation(() => undefined) // jsdom 은 메일 앱을 열지 못한다고 찍는다
    open()
    fill()
    send()
    await waitFor(() => expect(screen.getByText(/메일 앱을 열었어요/)).toBeTruthy())
    expect(post).not.toHaveBeenCalled()
    expect(inputs().message.value).toBe('적은 글')
  })

  it('꼭 적을 칸이 비면 보내지 않는다', () => {
    open()
    fireEvent.change(inputs().name, { target: { value: '김문의' } })
    fireEvent.submit(form())
    expect(window.alert).toHaveBeenCalledTimes(1)
    expect(post).not.toHaveBeenCalled()
  })
})

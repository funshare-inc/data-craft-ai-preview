import { describe, expect, it } from 'vitest'
import { sideOf, violationsOf } from '../scripts/check-boundaries.mjs'

describe('서버와 화면의 경계 검사', () => {
  it('서버 파일과 화면 파일을 나눈다', () => {
    expect(['server.ts', 'serverApp.ts', 'contactApi.ts'].map(sideOf)).toEqual(['server', 'server', 'server'])
    expect(['index.tsx', 'App.tsx', 'components/Hero.tsx'].map(sideOf)).toEqual(['screen', 'screen', 'screen'])
    expect(sideOf('vite.config.ts')).toBeNull()
  })

  it('화면이 서버 파일이나 서버 패키지를 부르면 줄 번호와 함께 잡는다', () => {
    const text = [
      "import React from 'react'",
      "import type { SendContactMail } from '../contactApi'",
      "import { createApp } from '@/serverApp'",
      "import nodemailer from 'nodemailer'",
      "const fs = await import('node:fs')",
    ].join('\n')
    expect(violationsOf('components/ContactPage.tsx', text)).toEqual([
      'components/ContactPage.tsx:2 → ../contactApi',
      'components/ContactPage.tsx:3 → @/serverApp',
      'components/ContactPage.tsx:4 → nodemailer',
      'components/ContactPage.tsx:5 → node:fs',
    ])
  })

  it('서버가 화면을 부르면 잡고, 같은 쪽끼리는 지나간다', () => {
    expect(violationsOf('contactApi.ts', "import { EMPTY_CONTACT_FORM } from './components/contactForm'")).toEqual([
      'contactApi.ts:1 → ./components/contactForm',
    ])
    expect(violationsOf('serverApp.ts', "import express from 'express'\nimport { x } from './contactApi'")).toEqual([])
    expect(violationsOf('components/Hero.tsx', "import { Language } from '../App'")).toEqual([])
  })
})

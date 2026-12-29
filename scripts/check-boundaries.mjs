// 서버 파일과 화면 파일이 서로를 부르지 않는지 본다. `npm run lint` 가 타입 검사 뒤에 돌린다.
//
//   서버: server.ts · serverApp.ts · contactApi.ts
//   화면: index.tsx · App.tsx · components/
//
// 화면은 서버에서만 도는 패키지(메일 보내기, 웹 서버, 환경 파일, node 내장 모듈)도 부르지 않는다.
// 화면 묶음에 들어가면 브라우저에서 돌지 않거나 서버 값이 새어 나간다.
import { readdirSync, readFileSync, realpathSync } from 'node:fs'
import { isBuiltin } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const SERVER_FILES = ['server', 'serverApp', 'contactApi']
const SERVER_PACKAGES = ['express', 'nodemailer', 'dotenv', 'tsx', 'vite']

/** 저장소 뿌리에서 잰 경로가 어느 쪽인가. 둘 다 아니면(시험 · 설정) null */
export const sideOf = (file) => {
  const name = file.replace(/\.tsx?$/, '')
  if (SERVER_FILES.includes(name)) return 'server'
  if (name === 'index' || name === 'App' || name.startsWith('components/')) return 'screen'
  return null
}

/** 파일 하나의 어긋난 import 글 목록. file 은 저장소 뿌리에서 잰 경로 */
export const violationsOf = (file, text) => {
  const side = sideOf(file)
  if (!side) return []
  return ts.preProcessFile(text, true, true).importedFiles.flatMap(({ fileName: spec, pos }) => {
    const where = `${file}:${text.slice(0, pos).split('\n').length} → ${spec}`
    if (spec.startsWith('.') || spec.startsWith('@/')) {
      const target = spec.startsWith('@/') ? spec.slice(2) : path.posix.join(path.posix.dirname(file), spec)
      const other = sideOf(path.posix.normalize(target))
      return other && other !== side ? [where] : []
    }
    if (side !== 'screen') return []
    const name = spec.split('/')[0]
    return isBuiltin(spec) || SERVER_PACKAGES.includes(name) ? [where] : []
  })
}

const sourceFiles = (dir) =>
  readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap((entry) => {
    const rel = path.posix.join(dir, entry.name)
    if (entry.isDirectory()) return dir === '.' && entry.name !== 'components' ? [] : sourceFiles(rel)
    return /\.tsx?$/.test(entry.name) && !entry.name.endsWith('.d.ts') ? [rel] : []
  })

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const files = sourceFiles('.').filter(sideOf)
  const found = files.flatMap((file) => violationsOf(file, readFileSync(path.join(ROOT, file), 'utf8')))
  if (found.length > 0) {
    console.error(`서버와 화면의 경계를 넘은 import ${found.length}줄 (규칙: CLAUDE.md 「층과 경계」)`)
    for (const line of found) console.error(`  ${line}`)
    process.exit(1)
  }
  console.log(`서버와 화면의 경계: 어긋남 0 (${files.length}파일)`)
}

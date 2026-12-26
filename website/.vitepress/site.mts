// Site-specific values. Everything else in .vitepress is shared by the Nitro library sites.
export const name = 'Nitro WebView'
export const repository = 'https://github.com/l2hyunwoo/nitro-webview'
const stableUrl = 'https://l2hyunwoo.github.io/nitro-webview/'
export const siteUrl = `${stableUrl}next/`
/** Folders, relative to this project. */
export const content = 'content'
export const output = '.vitepress/dist'
/** Uses the default heading anchors of VitePress. */
export const anchor = undefined
/** True on the branch that builds the docs for the next major version. */
export const prerelease = true
/** The stable version comes first. */
export const versions = [
  { name: '0.x', url: stableUrl },
  { name: '1.x (next)', url: siteUrl },
]
export const editPattern = `${repository}/edit/next/website/content/:path`
export const description = {
  en: 'Show web content in React Native with typed props, methods, and events, built on Nitro Modules.',
  ko: 'Nitro Modules로 만든 React Native WebView. 타입이 있는 props, 메서드, 이벤트로 웹 콘텐츠를 표시합니다.',
}
export const nav = {
  docs: 'start/installation',
  reference: 'reference/props',
}

type Page = readonly [english: string, korean: string, path: string]
type Group = readonly [english: string, korean: string, pages: readonly Page[]]

export const groups: readonly Group[] = [
  [
    'Get started',
    '시작하기',
    [
      ['Installation', '설치', 'start/installation'],
      ['Your first WebView', '첫 WebView', 'start/quick-start'],
    ],
  ],
  [
    'Guides',
    '가이드',
    [
      ['Navigation', '탐색 제어', 'guides/navigation'],
      ['Messages & origins', '메시지와 origin', 'guides/messaging'],
      ['JavaScript', 'JavaScript 실행', 'guides/javascript'],
      ['Cookies & sessions', '쿠키와 세션', 'guides/cookies'],
      ['Downloads & uploads', '다운로드와 업로드', 'guides/downloads'],
      ['Media & permissions', '미디어와 권한', 'guides/permissions'],
      ['Migration', '마이그레이션', 'guides/migration'],
      ['Troubleshooting', '문제 해결', 'guides/troubleshooting'],
    ],
  ],
  [
    'Reference',
    'API Reference',
    [
      ['Props', 'Props', 'reference/props'],
      ['Methods', 'Methods', 'reference/methods'],
      ['Events', 'Events', 'reference/events'],
      ['Types', 'Types', 'reference/types'],
      ['Utilities', '유틸리티', 'reference/utilities'],
      ['Platform support', '플랫폼 지원', 'reference/platforms'],
      ['Stability', '안정성', 'reference/stability'],
    ],
  ],
]

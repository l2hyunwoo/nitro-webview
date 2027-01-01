---
layout: home
title: React Native WebView 라이브러리
home:
  title: "Nitro +\nWebView = 🚀"
  lead: 타입이 있는 props, 메서드, 이벤트를 제공하는 iOS·Android WebView입니다. 페이지를 열고, 메시지를 주고받고, 탐색을 제어합니다.
  install: |-
    npm install @nitro-webview/react-native@next \
      react-native-nitro-modules@1.0.0-nightly.145.g8bde43445887 \
      nitro-core@1.0.0-nightly.145.g8bde43445887
  mascot: { width: 640, height: 510 }
  actions:
    - { text: 설치하기, link: /ko/start/installation }
    - { text: API 보기, link: /ko/reference/props }
  tasksTitle: 무엇을 하려고 하나요?
  tasks:
    - text: 첫 페이지 표시하기
      link: /ko/start/quick-start
      details: URL이나 HTML을 열고 뷰의 메서드를 호출합니다.
    - text: 페이지와 메시지 주고받기
      link: /ko/guides/messaging
      details: 메시지를 처리하기 전에 보낸 쪽을 확인합니다.
    - text: 링크와 방문 기록 제어하기
      link: /ko/guides/navigation
      details: 링크를 허용하거나 막고, 앱에서 엽니다.
    - text: 로그인을 공유하거나 분리하기
      link: /ko/guides/cookies
      details: 공유 쿠키와 비공개 세션 중에서 고릅니다.
    - text: react-native-webview에서 옮기기
      link: /ko/guides/migration
      details: Props, 메서드, 이벤트를 비교합니다.
    - text: 0.x에서 업그레이드하기
      link: /ko/guides/migration#from-0-x-to-1-0
      details: 새 패키지 이름과 바뀌는 점을 확인합니다.
---

<LibraryHome>

<div>

## 플랫폼마다 다른 기능이 있습니다 {#some-features-differ-by-platform}

같은 props를 쓰지만 iOS와 Android가 제공하는 제어 기능은 다릅니다.

```tsx
import { NitroWebView } from '@nitro-webview/react-native'

export default function Screen() {
  return (
    <NitroWebView
      style={{ flex: 1 }}
      source={{ uri: 'https://example.com' }}
      onMessage={({ nativeEvent }) => {
        console.log(nativeEvent.data)
      }}
    />
  )
}
```

</div>

| 기능 | iOS | Android |
| --- | --- | --- |
| 비공개 세션 | 뷰마다 분리 | 지원하지 않음 |
| `getCookies()` | 모든 속성 | 이름과 값 |
| 방문 기록 삭제 | 영향 없음 | 지원 |
| 웹 프로세스 종료 후 | 뷰를 다시 로드 | 다시 마운트(API 26+) |

</LibraryHome>

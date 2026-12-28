---
layout: home
title: React Native WebView 라이브러리
home:
  title: "Nitro +\nWebView = 🚀"
  lead: React Native 앱의 iOS와 Android 화면에 웹 페이지를 보여 줍니다. 페이지와 메시지를 주고받고, 어떤 링크를 열지도 앱에서 정할 수 있습니다. New Architecture를 쓰는 React Native 0.88 이상이 필요합니다.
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
      details: URL이나 HTML을 열고 새로 고침 같은 메서드를 호출합니다.
    - text: 페이지와 메시지 주고받기
      link: /ko/guides/messaging
      details: 누가 보냈는지 확인하고 메시지를 처리합니다.
    - text: 링크와 방문 기록 다루기
      link: /ko/guides/navigation
      details: 링크를 열거나 막고, 앱에서 대신 엽니다.
    - text: 로그인을 공유하거나 분리하기
      link: /ko/guides/cookies
      details: 공유 쿠키와 비공개 세션 중에서 고릅니다.
    - text: react-native-webview에서 옮기기
      link: /ko/guides/migration
      details: 달라지는 props와 메서드, 이벤트를 확인합니다.
    - text: 0.x에서 업그레이드하기
      link: /ko/guides/migration#from-0-x-to-1-0
      details: 새 패키지 이름과 바뀌는 점을 확인합니다.
---

<LibraryHome>

<div>

## 플랫폼마다 다른 기능이 있습니다 {#some-features-differ-by-platform}

두 플랫폼에 같은 props를 넘기지만 한쪽에서만 동작하는 기능이 있습니다. 쓰려는 기능이 있다면 아래 표를 먼저 확인하세요.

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
| 비공개 세션 | WebView마다 따로 | 지원하지 않음 |
| `getCookies()` | 이름과 값, 속성 | 이름과 값 |
| 방문 기록 지우기 | 효과 없음 | 지원 |
| 웹 페이지 프로세스가 죽었을 때 앱이 할 일 | `reload()` 호출 | `key`를 바꿔 다시 마운트(API 26 이상) |

</LibraryHome>

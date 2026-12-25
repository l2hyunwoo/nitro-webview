# 안정성

이 규칙은 1.0.0 정식 버전부터 적용합니다. `1.0.0-next` 버전은 아직 바뀔 수 있습니다.

## 등급 {#grades}

| 등급 | 약속 |
| --- | --- |
| stable | 호환되지 않는 변경은 major 버전에서만 합니다 |
| experimental | Minor 버전에서 바뀌거나 없어질 수 있으며, changelog에 적습니다 |
| internal | Export돼 있지만 앱에서 쓰라고 만든 것이 아닙니다. 어느 버전에서든 바뀌거나 없어질 수 있습니다 |
| deprecated | 아직 동작하지만 이후 major 버전에서 없앱니다 |

이 페이지에 따로 적지 않은 prop, 메서드, 이벤트, export는 모두 stable입니다. [전체 export 목록](https://github.com/l2hyunwoo/nitro-webview/tree/next/api)은 저장소에 있습니다. 패키지 루트에서 가져오는 것만 공개 API이고, 내부 경로를 직접 import하는 것은 지원하지 않습니다.

## 호환되지 않는 변경의 기준 {#what-counts-as-breaking}

- Stable 항목이나 payload 필드를 없애거나 이름을 바꾸는 것
- 선택이던 입력을 필수로 만들거나 받는 값의 범위를 줄이는 것
- 기본값, 반환값, Promise가 reject되는 조건, `onError`의 domain, 로드 이벤트의 순서를 바꾸는 것
- 한쪽 플랫폼의 지원을 중단하는 것

Minor 버전에서는 export, 선택 prop, 선택 payload 필드가 추가될 수 있습니다. `navigationType`처럼 라이브러리가 보내는 union 값도 늘어날 수 있으니 기본 분기를 두세요. 오류 메시지의 문구는 API에 포함되지 않습니다.

Stable 항목을 없앨 때는 먼저 minor 버전에서 대안과 함께 deprecated로 표시하고, 그다음 major 버전에서 제거합니다.

## Stable이 아닌 export {#exports-that-are-not-stable}

| Export | 이유 | 등급 |
| --- | --- | --- |
| `callback` | 받은 인자를 그대로 반환합니다. 함수를 바로 전달하세요 | deprecated |
| `BRIDGE_NAME`, `ANDROID_NATIVE_BRIDGE_NAME`, `buildBridgeScript`, `buildPostMessageScript`, `encodeJsStringLiteral`, `evaluateBridgeScript`, `BridgePlatform`, `IosBridgeSandbox`, `AndroidBridgeSandbox`, `AndroidNativeBridge`, `WebKitMessageHandler` | 페이지 bridge script와 테스트용 sandbox | internal |
| `createLoadStartDispatcher`, `createLoadDispatcher`, `createLoadEndDispatcher`, `LoadStartDispatcher`, `LoadDispatcher`, `LoadEndDispatcher`, `LoadEndOutcome`, `NativeLoadStartPayload`, `NativeLoadPayload`, `NativeLoadEndPayload`, `OnLoadStart`, `OnLoad`, `OnLoadEnd` | 로드 이벤트 중복 제거. 컴포넌트에서는 쓰지 않습니다 | internal |
| `sourceToCommand`, `normalizeHtmlSource`, `NativeViewCommand`, `LoadUrlCommand`, `LoadHtmlCommand` | Source 변환. 컴포넌트에서는 쓰지 않습니다 | internal |
| `BlobDownloadRequest`, `BlobDownloadResult` | Android blob reader 프로토콜 | internal |

다음은 experimental입니다.

- `dispose()`처럼 [메서드](./methods.md) 문서에 없는 ref 멤버. WebView는 컴포넌트가 정리하므로 `dispose()`를 직접 호출하지 마세요.
- `@nitro-webview/nitro-ui`의 ref에서 접근할 수 있는 prop과 NitroUI 뷰 멤버. Prop은 React로 전달하세요.
- [JavaScript를 끈 상태](../guides/javascript.md#disable-javascript)에서 메서드를 호출한 결과.

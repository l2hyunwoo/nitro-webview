# 안정성

이 규칙은 1.0.0 정식 버전부터 적용합니다. `1.0.0-next` 버전은 아직 바뀔 수 있습니다.

## 등급 {#grades}

| 등급 | 약속 |
| --- | --- |
| stable(안정) | 기존 코드가 깨지는 변경은 메이저 버전에서만 합니다 |
| experimental(실험) | 마이너 버전에서 바뀌거나 없어질 수 있습니다. 그때는 changelog에 적습니다 |
| internal(내부용) | 가져다 쓸 수는 있지만 앱에서 쓰라고 만든 것이 아닙니다. 어느 버전에서든 바뀌거나 없어질 수 있습니다 |
| deprecated(지원 종료 예정) | 아직 동작하지만 이후 메이저 버전에서 없앱니다 |

이 쪽에 따로 적지 않은 prop, 메서드, 이벤트, export는 모두 안정 등급입니다. [전체 export 목록](https://github.com/l2hyunwoo/nitro-webview/tree/next/api)은 저장소에 있습니다. 패키지 이름으로 바로 가져오는 것만 공개 API입니다. 패키지 안의 파일 경로를 적어 가져오는 방법은 지원하지 않습니다.

## 호환되지 않는 변경의 기준 {#what-counts-as-breaking}

다음을 기존 코드가 깨지는 변경으로 봅니다.

- 안정 등급인 항목이나 이벤트가 전달하는 값의 필드를 없애거나 이름을 바꾸는 것
- 선택이던 입력을 필수로 만들거나 받는 값의 범위를 줄이는 것
- 기본값, 반환값, Promise가 거부되는 조건, `onError`의 domain, 로드 이벤트의 순서를 바꾸는 것
- 한쪽 플랫폼의 지원을 중단하는 것

마이너 버전에서는 export가 늘거나, 넣지 않아도 되는 prop과 필드가 추가될 수 있습니다. `navigationType`처럼 정해진 값 가운데 하나를 라이브러리가 보내 주는 경우에는 새 값이 늘어날 수 있으니, 모르는 값이 왔을 때 처리할 기본 분기를 두세요. 오류 메시지의 문구는 API에 포함되지 않습니다.

안정 등급인 항목을 없앨 때는 먼저 마이너 버전에서 지원 종료 예정으로 표시하고 대신 쓸 것을 알려 줍니다. 실제로 없애는 것은 그 뒤의 메이저 버전입니다.

## Stable이 아닌 export {#exports-that-are-not-stable}

| Export | 이유 | 등급 |
| --- | --- | --- |
| `callback` | 받은 인자를 그대로 돌려줍니다. 함수를 바로 넘기세요 | deprecated |
| `BRIDGE_NAME`, `ANDROID_NATIVE_BRIDGE_NAME`, `buildBridgeScript`, `buildPostMessageScript`, `encodeJsStringLiteral`, `evaluateBridgeScript`, `BridgePlatform`, `IosBridgeSandbox`, `AndroidBridgeSandbox`, `AndroidNativeBridge`, `WebKitMessageHandler` | 페이지와 메시지를 주고받는 스크립트와 테스트용 sandbox | internal |
| `createLoadStartDispatcher`, `createLoadDispatcher`, `createLoadEndDispatcher`, `LoadStartDispatcher`, `LoadDispatcher`, `LoadEndDispatcher`, `LoadEndOutcome`, `NativeLoadStartPayload`, `NativeLoadPayload`, `NativeLoadEndPayload`, `OnLoadStart`, `OnLoad`, `OnLoadEnd` | 로드 이벤트가 중복되지 않게 거르는 함수와 타입. 컴포넌트에서는 쓰지 않습니다 | internal |
| `sourceToCommand`, `normalizeHtmlSource`, `NativeViewCommand`, `LoadUrlCommand`, `LoadHtmlCommand` | `source`를 변환하는 함수와 타입. 컴포넌트에서는 쓰지 않습니다 | internal |
| `BlobDownloadRequest`, `BlobDownloadResult` | Android에서 blob을 읽을 때 주고받는 값의 타입 | internal |

다음은 실험(experimental) 등급입니다.

- `dispose()`처럼 [메서드](./methods.md) 문서에 없는데 ref로 접근할 수 있는 멤버. WebView는 컴포넌트가 정리하므로 `dispose()`를 직접 호출하지 마세요.
- `@nitro-webview/nitro-ui`의 ref에서 접근할 수 있는 prop과 NitroUI 뷰 멤버. prop은 ref로 바꾸지 말고 React로 넘기세요.
- [JavaScript를 끈 상태](../guides/javascript.md#disable-javascript)에서 메서드를 호출한 결과.

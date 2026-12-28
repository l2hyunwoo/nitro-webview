# 유틸리티

패키지에서는 컴포넌트 말고도 몇 가지 보조 함수를 가져올 수 있습니다. 앱에서는 대부분 `NitroWebView`와 페이지 이동에 쓰는 함수만 있으면 됩니다. 아래 함수 가운데 일부는 내부용이라 어느 버전에서든 바뀔 수 있으니 앱에서 쓰지 마세요. 어떤 것이 내부용인지는 [안정성](./stability.md)에 있습니다.

## 콜백과 탐색 {#callbacks-and-navigation}

| Export | 용도 |
| --- | --- |
| `callback` | 지원 종료 예정(deprecated)입니다. 받은 인자를 그대로 돌려주기만 하므로 함수를 바로 넘기세요. `@nitro-webview/nitro-ui`에는 없습니다 |
| `DEFAULT_ORIGIN_WHITELIST` | 고정 HTTP/HTTPS 패턴 `['http://*', 'https://*']` |
| `originMatches(url, patterns)` | 절대 URL의 origin을 대소문자 구분 없는 `*` 패턴으로 비교 |
| `createOriginWhitelistGuard(patterns, handler?)` | Origin이 일치할 때 선택적인 핸들러 결정도 적용 |
| `wrapWithOriginWhitelist(handler, patterns?)` | 같은 origin 정책으로 핸들러 감싸기 |

패턴은 `*`를 지원하며 정규식이 아닙니다. 빈 배열은 모두 차단합니다. 잘못된 URL은 일치하지 않습니다. URL에서는 기본 포트와 경로를 지우지만 패턴은 적은 그대로 비교합니다. 그래서 `https://app.example.com:443`이나 `https://app.example.com/` 같은 패턴은 어떤 URL과도 일치하지 않습니다. 메시지·미디어의 **정확한 origin** 배열과는 다른 규칙입니다.

## Source 변환 {#source-conversion}

`isHtmlSource`와 `isUriSource`는 `source`가 HTML인지 URL인지 알려 줍니다. `sourceToCommand`는 `source`를 `NativeViewCommand`로 바꿉니다. `NativeViewCommand`는 `LoadUrlCommand`나 `LoadHtmlCommand`입니다. `normalizeHtmlSource`는 HTML만 바꾸고, URL이면 `null`을 돌려줍니다.

페이지를 열 때는 컴포넌트에 `source`를 넘기면 되므로 이 함수들은 필요 없습니다. 호출해도 페이지가 열리지 않으며, 네이티브 코드가 하는 `source`와 헤더 검사를 건너뛸 수도 없습니다.

## 이벤트 dispatcher {#event-dispatchers}

앱에서는 이 함수 대신 컴포넌트의 이벤트 prop을 쓰세요. `createLoadStartDispatcher`, `createLoadDispatcher`, `createLoadEndDispatcher`는 네이티브 코드가 보낸 값을 변환하고, 같은 `navigationId`로는 핸들러를 한 번만 호출합니다. `createLoadEndDispatcher`가 받는 값에는 `LoadEndOutcome`도 있습니다.

## Bridge script {#bridge-scripts}

페이지와 앱이 메시지를 주고받을 때 쓰는 스크립트를 만드는 함수입니다. `BRIDGE_NAME`과 `ANDROID_NATIVE_BRIDGE_NAME`은 양쪽 끝의 이름입니다. `buildBridgeScript`와 `buildPostMessageScript`는 스크립트를 만들고, `encodeJsStringLiteral`은 스크립트에 넣을 문자열을 이스케이프합니다. `evaluateBridgeScript`는 직접 넘긴 sandbox에서 스크립트를 실행하며, 주로 WebView 없이 테스트할 때 씁니다.

이렇게 만든 스크립트가 앱에서 메시지를 받아 주지는 않으며, 누가 보냈는지 증명하지도 않습니다. 페이지가 보낸 JSON만 믿고 권한이 필요한 동작을 허용하지 마세요. 먼저 [누가 보냈는지 확인](../guides/messaging.md)해야 합니다.

`BlobDownloadRequest`, `BlobDownloadResult`와 sandbox 타입은 타입일 뿐이라 이것으로 다운로드를 시작할 수는 없습니다. [blob 다운로드](../guides/downloads.md#blob-downloads)는 컴포넌트가 알아서 읽습니다.

패키지에서 가져올 수 있는 타입은 모두 [Types](./types.md)에 있습니다. 패키지 루트에서 내보내지 않는 것은 공개 API가 아닙니다.

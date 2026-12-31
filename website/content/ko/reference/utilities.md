# 유틸리티

Package root는 컴포넌트와 함께 helper를 내보냅니다. 일반 앱에서는 주로 `NitroWebView`와 탐색 helper를 사용합니다. 바뀔 수 있는 범위는 [안정성](./stability.md)에 있습니다.

## 콜백과 탐색 {#callbacks-and-navigation}

| Export | 용도 |
| --- | --- |
| `callback` | Deprecated. 받은 인자를 그대로 반환하므로 함수를 바로 전달하세요. `@nitro-webview/nitro-ui`에는 없음 |
| `DEFAULT_ORIGIN_WHITELIST` | 고정 HTTP/HTTPS 패턴 `['http://*', 'https://*']` |
| `originMatches(url, patterns)` | 절대 URL의 origin을 대소문자 구분 없는 `*` 패턴으로 비교 |
| `createOriginWhitelistGuard(patterns, handler?)` | Origin이 일치할 때 선택적인 핸들러 결정도 적용 |
| `wrapWithOriginWhitelist(handler, patterns?)` | 같은 origin 정책으로 핸들러 감싸기 |

패턴은 `*`를 지원하며 정규식이 아닙니다. 빈 배열은 모두 차단합니다. 잘못된 URL은 일치하지 않습니다. URL에서는 기본 포트와 경로를 지우지만 패턴은 적은 그대로 비교합니다. 그래서 `https://app.example.com:443`이나 `https://app.example.com/` 같은 패턴은 어떤 URL과도 일치하지 않습니다. 메시지·미디어의 **정확한 origin** 배열과는 다른 규칙입니다.

## Source 확인 {#source-checks}

`isUriSource(source)`는 `source`에 비어 있지 않은 문자열 `uri`가 있으면 `true`입니다. `isHtmlSource(source)`는 문자열 `html`이 있으면 `true`입니다. 헤더, method, body는 확인하지 않습니다. 네이티브 뷰가 로드할 때 확인합니다.

Package root의 전체 타입 발췌는 [Types](./types.md)를 참고하세요. `src/index.ts`에서 내보내지 않은 내부 선언은 공개 진입점이 아닙니다.

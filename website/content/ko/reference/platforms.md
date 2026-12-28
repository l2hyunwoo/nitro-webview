# 플랫폼 지원

Android와 iOS 네이티브 뷰를 지원합니다. Web·macOS·Windows·visionOS·tvOS 구현은 없습니다.

## 개발 기준 {#development-baseline}

지원하는 React Native·React·Nitro Modules 버전과 Android·iOS 최소 버전은 [설치 요구 사항](../start/installation.md#requirements)을 확인하세요.

| React Native | React | Nitro Modules | iOS | Android |
| --- | --- | --- | --- | --- |
| 0.88.0 | 19.3.0 | 0.37.2 | 확인 | 확인 |
| 0.88.2 | 19.3.1 | 0.37.2 | 확인 | 확인 |
| 0.89.0 | 19.3.0 | 0.37.2 | 타입만 | 타입만 |
| 0.89.1 | 19.3.1 | 0.37.2 | 확인 | 확인 |

"확인"은 npm 패키지를 설치한 새 앱이 iOS 시뮬레이터 또는 Android 에뮬레이터에서 저장소의 스모크 테스트를 통과했다는 뜻입니다. "타입만"은 패키지 설치와 TypeScript 타입 검사만 통과했고 앱은 실행하지 않았다는 뜻입니다.

API 최소 버전은 기기 검증 결과가 아닙니다. Peer 범위 안의 이후 버전도 별도 검증이 필요합니다.

## 확인한 버전 {#checked-versions}

저장소의 스모크 테스트(모든 메서드 호출)를 아래 버전에서 실행했습니다. 모두 시뮬레이터와 에뮬레이터이고, 실제 기기에서는 실행하지 않았습니다.

| 앱 | 플랫폼 | 최소 버전 | 실행한 가장 낮은 버전 | 실행한 가장 높은 버전 |
| --- | --- | --- | --- | --- |
| React Native 0.88.0 | iOS | 15.1 | 26.0.1 | 27.2 |
| React Native 0.88.0 | Android | API 24 | API 24, WebView 53 | API 36.1, WebView 134 |

예제 앱은 iOS 15.1부터 설치되도록 빌드되지만, 26.0.1보다 낮은 iOS에서는 실행하지 못했습니다. Xcode 27.2에서 해당 시뮬레이터를 내려받을 수 없기 때문입니다.

에뮬레이터는 시스템 이미지에 들어 있는 WebView를 씁니다. Google Play에서 WebView를 업데이트받는 기기의 버전은 이보다 높습니다.

## 동작 차이 {#behavior-differences}

| 기능 | iOS | Android |
| --- | --- | --- |
| 비공개 세션 | 마운트별 비영구 store | `incognito=true` 설정 거부 |
| 공유 쿠키 | 선택적으로 앱 쿠키를 한 번 가져옴 | 프로세스 전체 CookieManager |
| 탐색 대기 | 비동기, 라이브러리 시간 제한 없음 | 250ms 대기 예산, 시간 초과 시 허용 |
| Source·POST 가로채기 | 플랫폼 탐색 정책 | Source·POST는 override 훅 우회 |
| Iframe 가로채기 | 별도 활성화 없이 전달 | `interceptSubframeNavigation`으로 활성화 |
| 초기 스크립트 | Document-start user script | 지원 기능에 따라 다름. 이전 WebView는 대체 시점 사용. |
| 메시지 발신 정보 | WebKit frame security origin | `WEB_MESSAGE_LISTENER` 필요 |
| Blob 결과 | 임시 파일 URL | Data URL. 8MiB·reader 1개·30초. |
| 히스토리 삭제 | No-op. 초기화하려면 다시 마운트. | 현재 페이지 외 항목 삭제 |
| Scroll 비활성화·bounces | 지원 | No-op |
| Overview scaling | No-op | `scalesPageToFit` |
| `file://` source | 앱이 읽을 수 있는 파일을 엶 | `allowFileAccess`가 `false`가 아니면 열림 |
| 미디어 origin prop | 무시. 시스템 웹사이트 프롬프트 사용. | 정확한 origin allowlist. 기본 차단. |
| Renderer 복구 | 기존 뷰 reload | API 26+: 기존 뷰 파괴, 다시 마운트 |
| 쿠키 속성 조회 | 선택 store의 속성 | 이름·값만 조회 |

## iOS 초기 설정 {#initial-only-ios-props}

`incognito`, `sharedCookiesEnabled`, `javaScriptEnabled`, `mediaPlaybackRequiresUserAction`, `allowsInlineMediaPlayback`을 바꾸려면 다시 마운트하세요.

## Android WebView 기능 {#android-webview-features}

설치된 System WebView 버전은 Android API 수준과 별개입니다. 지원 기기에서 `WEB_MESSAGE_LISTENER`, `DOCUMENT_START_SCRIPT`의 동작을 확인하세요. 미지원 환경에 메시지 정책을 지정하면 차단합니다. 초기 주입에는 대체 시점이 있습니다.

위에서 가장 낮은 Android 버전에서는 다음 기능이 다르게 동작합니다.

| 기능 | API 24, WebView 53 |
| --- | --- |
| `onRenderProcessGone` | 지원하지 않음. 웹 콘텐츠가 비정상 종료되면 앱도 종료됨 |
| `allowedMessageOrigins` | `onError`로 알리고 모든 메시지를 차단 |
| `injectedJavaScriptBeforeContentLoaded` | 페이지마다 한 번 실행하지만, 페이지의 스크립트보다 늦을 수 있음 |

실제 기기 검증에는 저장소의 playground를 사용하세요. 호스트·단위 테스트만으로 브라우저 동작이나 하드웨어 접근을 검증할 수는 없습니다.

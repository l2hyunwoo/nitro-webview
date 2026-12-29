# 플랫폼 지원

Android와 iOS 네이티브 뷰를 지원합니다. Web·macOS·Windows·visionOS·tvOS 구현은 없습니다.

## 개발 기준 {#development-baseline}

New Architecture가 필요합니다. React Native의 peer 범위는 `>=0.88.0`이고, Nitro peer는 특정 Nitro Modules 1.0 사전 배포 버전 하나로 고정돼 있습니다. 범위 안이라도 이후에 나온 React Native 버전은 따로 확인해야 합니다.

| 앱 | React | Nitro Modules | iOS | Android |
| --- | --- | --- | --- | --- |
| React Native 0.88.0 | 19.3.0 | `1.0.0-nightly.145` | 확인 | 확인 |
| React Native 0.88.2 | 19.3.1 | `1.0.0-nightly.145` | 확인 | 확인 |
| React Native 0.89.1 | 19.3.1 | `1.0.0-nightly.145` | 확인 | 확인. [임시 Gradle 설정](../start/installation.md#react-native-0-89-on-android) 필요 |
| NitroUI 0.3.0 | 19.3.0 | `1.0.0-alpha.nightly.137` | 확인 | 확인 |
| NitroUI 0.8.0 | 19.3.0 | `1.0.0-alpha.nightly.137` | 확인 | 확인 |

"확인"은 npm 패키지를 설치한 새 앱이 iOS 시뮬레이터 또는 Android 에뮬레이터에서 저장소의 스모크 테스트를 통과했다는 뜻입니다.

NitroUI 앱에는 NitroUI가 고정한 React 19.3.0을 설치하세요. 다른 버전을 쓰면 앱에 React가 두 개 설치됩니다.

앱의 최소 배포 버전은 iOS 16, Android API 24입니다. NitroUI 앱은 Android API 26부터 지원합니다. 최소 버전이라고 해서 해당 기기에서 검증했다는 뜻은 아닙니다.

## 확인한 버전 {#checked-versions}

저장소의 스모크 테스트(모든 메서드 호출과 이벤트 발생)를 아래 버전에서 실행했습니다. 모두 시뮬레이터와 에뮬레이터이고, 실제 기기에서는 실행하지 않았습니다.

| 앱 | 플랫폼 | 최소 버전 | 실행한 가장 낮은 버전 | 실행한 가장 높은 버전 |
| --- | --- | --- | --- | --- |
| React Native 0.88.0 | iOS | 16.0 | 26.0.1 | 27.2 |
| React Native 0.88.0 | Android | API 24 | API 24, WebView 53 | API 36.1, WebView 134 |
| NitroUI 0.3.0 | iOS | 16.0 | 26.0.1 | 27.2 |
| NitroUI 0.3.0 | Android | API 26 | API 26, WebView 58 | API 36.1, WebView 134 |

예제 앱은 iOS 16.0부터 설치되도록 빌드되지만, 26.0.1보다 낮은 iOS에서는 실행하지 못했습니다. Xcode 27.2에서 해당 시뮬레이터를 내려받을 수 없기 때문입니다.

에뮬레이터는 시스템 이미지에 들어 있는 WebView를 씁니다. Google Play에서 WebView를 업데이트받는 기기의 버전은 이보다 높습니다.

## 동작 차이 {#behavior-differences}

| 기능 | iOS | Android |
| --- | --- | --- |
| 비공개 세션 | 마운트별 비영구 store | `incognito=true` 설정 거부 |
| 공유 쿠키 | 선택적으로 앱 쿠키를 한 번 가져옴 | 프로세스 전체 CookieManager |
| 탐색 대기 | 비동기, 라이브러리 시간 제한 없음 | 라이브러리 시간 제한 없음, 늦은 `true`는 URL을 다시 엶 |
| Source·POST 가로채기 | 플랫폼 탐색 정책 | Source·POST는 override 훅 우회 |
| Iframe 가로채기 | 별도 활성화 없이 전달 | `interceptSubframeNavigation`으로 활성화 |
| 초기 스크립트 | Document-start user script | 지원 기능에 따라 다름. 이전 WebView는 대체 시점 사용. |
| 메시지 발신 정보 | WebKit frame security origin | `WEB_MESSAGE_LISTENER` 필요 |
| Blob 결과 | 임시 파일 URL | Data URL. 8MiB·reader 1개·30초. |
| 히스토리 삭제 | No-op. 초기화하려면 다시 마운트. | 현재 페이지 외 항목 삭제 |
| Scroll 비활성화·bounces | 지원 | No-op |
| Overview scaling | No-op | `scalesPageToFit` |
| `file://` source | 앱이 읽을 수 있는 파일을 엶 | `allowFileAccess`가 `false`이면 `file:///android_asset/`와 `file:///android_res/`로 시작하는 URL만 열림 |
| 미디어 origin prop | 무시. 시스템 웹사이트 프롬프트 사용. | 정확한 origin allowlist. 기본 차단. |
| Renderer 복구 | 기존 뷰 reload | API 26+: 기존 뷰 파괴, 다시 마운트 |
| 쿠키 속성 조회 | 선택 store의 속성 | 이름·값만 조회 |

## iOS 초기 설정 {#initial-only-ios-props}

`incognito`, `sharedCookiesEnabled`, `javaScriptEnabled`, `mediaPlaybackRequiresUserAction`, `allowsInlineMediaPlayback`을 바꾸려면 다시 마운트하세요.

## Android WebView 기능 {#android-webview-features}

설치된 System WebView 버전은 Android API 수준과 별개입니다. 지원 기기에서 `WEB_MESSAGE_LISTENER`, `DOCUMENT_START_SCRIPT`의 동작을 확인하세요. 미지원 환경에 메시지 정책을 지정하면 차단합니다. 초기 주입에는 대체 시점이 있습니다.

위에서 가장 낮은 버전에서는 다음 기능이 다르게 동작합니다.

| 기능 | API 24, WebView 53 | API 26, WebView 58 |
| --- | --- | --- |
| `onRenderProcessGone` | 지원하지 않음. 웹 콘텐츠가 비정상 종료되면 앱도 종료됨 | 동작함 |
| `allowedMessageOrigins` | `onError`로 알리고 모든 메시지를 차단 | API 24와 같음 |
| `injectedJavaScriptBeforeContentLoaded` | 페이지마다 한 번 실행하지만, 페이지의 스크립트보다 늦을 수 있음 | API 24와 같음 |

저장소의 스모크 테스트는 iOS 시뮬레이터와 Android 에뮬레이터에서 모든 이벤트를 발생시키고 모든 메서드를 호출합니다. `requestFocus()`의 효과와, `source`·이벤트를 뺀 나머지 prop은 확인하지 않습니다.

실제 기기 검증에는 저장소의 playground를 사용하세요. 호스트·단위 테스트만으로 브라우저 동작이나 하드웨어 접근을 검증할 수는 없습니다.

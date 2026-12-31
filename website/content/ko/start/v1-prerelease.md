# 1.0 사전 배포 버전

1.0은 npm의 `next` 태그에 `@nitro-webview/react-native`라는 이름으로 배포하고 있습니다. 이 사이트의 다른 쪽은 모두 `nitro-webview` 0.x를 설명합니다.

::: warning 주의
`1.0.0-next` 버전은 아직 바뀔 수 있습니다. 프로덕션에서는 0.x를 사용하세요.
:::

## 설치 {#installation}

New Architecture를 사용하는 React Native 0.88 이상, iOS 16 이상, Android API 24 이상이 필요합니다.

패키지에 맞는 Nitro 버전을 먼저 확인합니다.

```sh
npm view @nitro-webview/react-native@next peerDependencies
```

두 Nitro 패키지의 버전은 서로 같습니다. 아래 명령의 `NITRO_VERSION`을 확인한 버전으로 바꿔 세 패키지를 함께 설치하세요.

```sh
npm install @nitro-webview/react-native@next react-native-nitro-modules@NITRO_VERSION nitro-core@NITRO_VERSION
```

iOS에서는 CocoaPods가 아니라 Swift Package Manager로 설치합니다. 먼저 앱의 최소 iOS 버전(deployment target)을 16.0 이상으로 바꾸세요. CocoaPods를 쓰는 앱이라면 변경 사항을 커밋한 뒤 다음 명령으로 전환하세요.

```sh
npx react-native spm add --deintegrate
```

이 명령은 `pod deintegrate`도 실행합니다. 이미 Swift Package Manager를 쓰는 앱이라면 대신 `npx react-native spm update`를 실행하세요.

Android에서는 0.x와 마찬가지로 [Mozilla Maven 저장소](./installation.md#android)를 추가해야 합니다. React Native 0.89를 쓴다면 아래 설정도 필요합니다.

그런 다음 두 플랫폼의 네이티브 앱을 다시 빌드하세요. NitroUI 앱이라면 대신 [`@nitro-webview/nitro-ui` README](https://github.com/l2hyunwoo/nitro-webview/blob/next/packages/nitro-ui/README.md)를 따르세요.

### React Native 0.89의 Android {#react-native-0-89-on-android}

Nitro Modules 1.0 사전 배포 버전은 React Native 0.89에 필요한 C++ 플래그를 아직 설정하지 않습니다. 플래그가 없으면 `react-native-nitro-modules` 빌드가 `'folly/folly-config.h' file not found`로 실패합니다. 이 문제를 고친 Nitro가 나올 때까지 앱의 `android/build.gradle` 끝에 다음 코드를 추가하세요.

```groovy
// Remove this block when a react-native-nitro-modules release sets these flags itself.
subprojects { subproject ->
    if (subproject.name == "react-native-nitro-modules") {
        subproject.plugins.withId("com.android.library") {
            subproject.android.defaultConfig.externalNativeBuild.cmake.cppFlags(
                "-DRN_SERIALIZABLE_STATE",
                "-DFOLLY_NO_CONFIG=1",
                "-DFOLLY_HAVE_CLOCK_GETTIME=1",
                "-DFOLLY_USE_LIBCPP=1",
                "-DFOLLY_CFG_NO_COROUTINES=1",
                "-DFOLLY_MOBILE=1",
                "-DFOLLY_HAVE_RECVMMSG=1",
                "-DFOLLY_HAVE_PTHREAD=1",
                "-DFOLLY_HAVE_XSI_STRERROR_R=1"
            )
        }
    }
}
```

React Native 0.88, iOS, NitroUI 앱에는 필요 없습니다.

## 0.x에서 달라진 점 {#changes-from-0-x}

prop, 메서드, 이벤트와 이벤트가 전달하는 값의 이름과 타입은 그대로입니다. 설치 방법과 다음 내용이 달라집니다.

- 패키지 이름이 `@nitro-webview/react-native`로 바뀌었습니다. import를 모두 바꾸세요.
- Nitro Modules는 정해진 1.0 사전 배포 버전 하나만 쓸 수 있고, `nitro-core`도 새로 필요합니다. 함께 쓰는 다른 Nitro 라이브러리도 Nitro Modules 1.0을 지원해야 합니다.
- iOS에서는 CocoaPods 대신 Swift Package Manager로 설치합니다. 최소 버전은 iOS 16입니다.
- `callback()`은 지원 종료 예정(deprecated)이며 받은 인자를 그대로 돌려주기만 합니다. 함수를 바로 넘기세요. 이벤트 prop은 Nitro Modules 0.x의 `{ f }` 객체를 더 이상 받지 않습니다.
- `NitroWebViewType`과 `NitroWebViewMethods`는 Nitro Modules 0.x의 `HybridView` 타입을 더 이상 확장하지 않습니다.
- `onShouldStartLoadWithRequest`의 최종 값이 `true`일 때만 페이지를 엽니다. 최종 값은 핸들러가 반환한 값이거나 Promise가 끝난 값입니다. 다른 값이거나 핸들러에서 오류가 나거나 Promise가 거부되면 두 플랫폼 모두 페이지를 막습니다. 0.x는 `false`일 때만 막습니다. 페이지를 열어야 하는 모든 경로에서 `true`를 반환하세요.
- Android에서 `fetch`를 기다린 뒤처럼 `onShouldStartLoadWithRequest`가 늦게 답해도 그 답을 따릅니다. 0.x는 약 250ms 안에 답이 없으면 페이지를 엽니다. 1.0은 `true`라는 답이 올 때까지 페이지를 열지 않으므로, 끝나지 않는 Promise가 있으면 페이지가 계속 열리지 않습니다. `interceptSubframeNavigation`을 켰을 때 iframe 요청에 늦게 답하면 항상 막습니다. 자세한 내용은 [Android의 늦은 응답](https://l2hyunwoo.github.io/nitro-webview/next/ko/guides/navigation#late-answers)에 있습니다.
- 페이지 스크립트와 로드 이벤트, `source` 변환에 쓰던 보조 함수와 그 타입, blob 다운로드 타입을 더 이상 내보내지 않습니다. [없어진 항목과 대신 쓸 것](https://l2hyunwoo.github.io/nitro-webview/next/ko/guides/migration#removed-exports)은 1.0의 옮기기 안내에 있습니다.

## 안정성 {#stability}

1.0.0부터는 기존 코드가 깨지는 변경을 메이저 버전에서만 합니다. 다음과 같이 표시한 것을 뺀 모든 prop, 메서드, 이벤트, export에 이 약속이 적용됩니다.

- **experimental**(실험): 마이너 버전에서 바뀔 수 있습니다. 바뀌면 changelog에 적습니다.
- **deprecated**(지원 종료 예정): 아직 동작하지만 이후 메이저 버전에서 없앱니다.

[전체 규칙과 예외 목록](https://l2hyunwoo.github.io/nitro-webview/next/ko/reference/stability)은 1.0 문서에 있습니다.

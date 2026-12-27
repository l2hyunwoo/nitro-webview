# 설치

라이브러리와 Nitro 런타임을 설치한 뒤 네이티브 앱을 다시 빌드합니다.

::: info 1.0 사전 배포 버전
이 문서는 `@nitro-webview/react-native`의 `1.0.0-next` 버전을 설명합니다. `nitro-webview` 0.x를 쓰고 있다면 [달라진 점](../guides/migration.md#from-0-x-to-1-0)부터 확인하세요.
:::

## 요구 사항 {#requirements}

- New Architecture를 사용하는 React Native **0.88** 이상
- 패키지의 `peerDependencies`에 적힌 것과 똑같은 버전의 `react-native-nitro-modules`와 `nitro-core`
- iOS **16** 이상, Android API **24** 이상

필요한 최소 조건일 뿐, 모든 조합을 테스트했다는 뜻은 아닙니다. [플랫폼 지원](../reference/platforms.md)을 확인하세요.

## 패키지 설치 {#add-the-packages}

설치할 버전에 맞는 Nitro 버전을 먼저 확인합니다.

```sh
npm view @nitro-webview/react-native@next peerDependencies
```

확인한 버전으로 세 패키지를 함께 설치합니다.

::: code-group
```sh [npm]
npm install @nitro-webview/react-native@next react-native-nitro-modules@<version> nitro-core@<version>
```
```sh [yarn]
yarn add @nitro-webview/react-native@next react-native-nitro-modules@<version> nitro-core@<version>
```
:::

NitroUI 앱에서는 `@nitro-webview/nitro-ui`를 사용합니다. 설정 방법은 [README](https://github.com/l2hyunwoo/nitro-webview/blob/next/packages/nitro-ui/README.md)에 있습니다. Prop, 메서드, 이벤트는 같습니다.

## iOS {#ios}

Nitro Modules 1.0은 CocoaPods가 아니라 Swift Package Manager(SPM)로 연결합니다. 앱의 모든 네이티브 의존성에 `Package.swift`가 있어야 합니다.

1. 앱의 iOS 배포 대상을 16.0 이상으로 설정합니다. SPM 설정이 이 값을 복사하므로 가장 먼저 바꿔야 합니다.
2. React Native 0.89로 만든 새 앱처럼 이미 SPM을 쓰는 앱이라면 다음 명령을 실행합니다.

   ```sh
   npx react-native spm update
   ```

   CocoaPods를 쓰는 앱이라면 변경 사항을 커밋한 뒤 다음 명령으로 전환합니다. 이 명령은 `pod deintegrate`도 실행합니다.

   ```sh
   npx react-native spm add --deintegrate
   ```

앱을 다시 빌드하고 실행합니다. Metro 새로고침만으로는 네이티브 바인딩이 설치되지 않습니다.

## Android {#android}

Autolinking으로 라이브러리를 등록합니다. 라이브러리나 Nitro 런타임을 추가·업그레이드했다면 Android 앱도 다시 빌드하고 설치하세요.

카메라·마이크·위치·파일 입력을 사용한다면 필요한 권한만 설정합니다. [미디어와 권한](../guides/permissions.md), [다운로드와 업로드](../guides/downloads.md)를 참고하세요.

라이브러리가 쓰는 `org.mozilla.components:support-utils`는 Mozilla Maven 저장소에만 있습니다. 앱의 `android/build.gradle` 끝에 저장소를 추가하세요.

```groovy
allprojects {
    repositories {
        maven { url "https://maven.mozilla.org/maven2" }
    }
}
```

앱이 저장소를 `settings.gradle`에서 선언한다면 `maven` 줄을 그곳에 추가합니다. 저장소가 없으면 빌드가 `Could not find org.mozilla.components:support-utils`로 실패합니다.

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

## Expo {#expo}

네이티브 autolinking을 사용하는 development build가 필요합니다. **Expo Go에는 이 네이티브 모듈이 없습니다.** 이 패키지는 config plugin을 제공하지 않습니다. 네이티브 프로젝트나 Expo 앱 설정에서 권한을 지정하고 필요에 따라 네이티브 앱을 다시 생성·빌드하세요.

## 코딩 에이전트 {#coding-agents}

1.0.0-next.4 다음 버전부터 `check` 명령과 설치한 버전에 맞는 [스킬](https://agentskills.io)이 들어 있습니다. 라이브러리를 쓸 때와 쓰지 말아야 할 때, 자주 하는 실수, 옮기는 방법을 담았습니다. 에이전트는 `node_modules` 안을 찾아보지 않으므로 프로젝트에 연결하세요.

```sh
npx skills sync
```

모든 의존 패키지의 스킬을 `.agents/skills`에 연결합니다. 쓰기 전에 내용을 확인하세요. 패키지를 추가하면 다시 실행하세요.

다음: [첫 WebView 렌더링](./quick-start.md).

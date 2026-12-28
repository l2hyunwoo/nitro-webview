# 설치

라이브러리와 Nitro 런타임을 설치한 뒤 네이티브 앱을 다시 빌드합니다.

::: info 1.0 사전 배포 버전
이 문서는 `@nitro-webview/react-native`의 `1.0.0-next` 버전을 설명합니다. `nitro-webview` 0.x를 쓰고 있다면 [달라진 점](../guides/migration.md#from-0-x-to-1-0)부터 확인하세요.
:::

## 요구 사항 {#requirements}

- New Architecture를 사용하는 React Native **0.88** 이상
- 패키지의 `peerDependencies`에 적힌 것과 똑같은 버전의 `react-native-nitro-modules`와 `nitro-core`
- iOS **16** 이상, Android API **24** 이상

실제로 실행해 본 버전은 [플랫폼 지원](../reference/platforms.md)에 있습니다.

## 패키지 설치 {#add-the-packages}

먼저 이 패키지에 맞는 Nitro 버전을 확인합니다.

```sh
npm view @nitro-webview/react-native@next peerDependencies
```

두 Nitro 패키지의 버전은 서로 같습니다. 아래 명령의 `NITRO_VERSION`을 확인한 버전으로 바꿔 세 패키지를 함께 설치하세요.

::: code-group
```sh [npm]
npm install @nitro-webview/react-native@next react-native-nitro-modules@NITRO_VERSION nitro-core@NITRO_VERSION
```
```sh [yarn]
yarn add @nitro-webview/react-native@next react-native-nitro-modules@NITRO_VERSION nitro-core@NITRO_VERSION
```
:::

NitroUI 앱에서는 `@nitro-webview/nitro-ui`를 씁니다. 설정 방법은 [README](https://github.com/l2hyunwoo/nitro-webview/blob/next/packages/nitro-ui/README.md)에 있고, props와 메서드, 이벤트는 이 문서와 같습니다.

## iOS {#ios}

Nitro Modules 1.0은 CocoaPods가 아니라 Swift Package Manager(SPM)로 설치합니다. 그래서 앱에서 쓰는 네이티브 라이브러리에 모두 `Package.swift`가 있어야 합니다.

1. 앱의 최소 iOS 버전(deployment target)을 16.0 이상으로 바꿉니다. 다음 단계의 명령이 이 값을 복사하므로 가장 먼저 바꿔야 합니다.
2. React Native 0.89로 만든 새 앱처럼 이미 SPM을 쓰는 앱이라면 다음 명령을 실행합니다.

   ```sh
   npx react-native spm update
   ```

   CocoaPods를 쓰는 앱이라면 변경 사항을 커밋한 뒤 다음 명령으로 전환합니다. 이 명령은 `pod deintegrate`도 실행합니다.

   ```sh
   npx react-native spm add --deintegrate
   ```

앱을 다시 빌드해서 실행하세요. 네이티브 코드가 바뀌었으므로 Metro만 새로 고쳐서는 적용되지 않습니다.

## Android {#android}

라이브러리는 자동으로 연결됩니다(autolinking). 라이브러리나 Nitro를 추가하거나 버전을 올렸다면 앱을 다시 빌드해서 설치하세요.

페이지에서 카메라나 마이크, 위치를 쓴다면 [필요한 권한](../guides/permissions.md)만 추가하세요. 파일 입력에는 권한이 필요 없지만 카메라 앱을 열 때는 예외가 있으니 [다운로드와 업로드](../guides/downloads.md)를 확인하세요.

라이브러리가 쓰는 `org.mozilla.components:support-utils`는 Mozilla Maven 저장소에만 있습니다. 앱의 `android/build.gradle` 끝에 저장소를 추가하세요.

```groovy
allprojects {
    repositories {
        maven { url "https://maven.mozilla.org/maven2" }
    }
}
```

저장소를 `settings.gradle`에 적는 앱이라면 `maven` 줄을 그 파일에 넣으세요. 이 저장소가 없으면 `Could not find org.mozilla.components:support-utils` 오류로 빌드가 실패합니다.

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

개발 빌드(development build)가 필요합니다. **Expo Go에는 이 라이브러리의 네이티브 코드가 없어서 동작하지 않습니다.** 따로 제공하는 config plugin은 없습니다. Expo로 네이티브 프로젝트를 만든다면 권한을 앱 설정에 적고 프로젝트를 다시 만드세요. 네이티브 프로젝트를 직접 관리한다면 그 프로젝트에 적으면 됩니다. 그다음 앱을 다시 빌드합니다.

이제 [첫 WebView](./quick-start.md)를 만들어 보세요.

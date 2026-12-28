# 설치

라이브러리와 Nitro 런타임을 설치한 뒤 네이티브 앱을 다시 빌드합니다.

::: info 버전 0.3.2
이 문서는 `0.3.2`를 설명합니다. 이전 버전에서 올린다면 [옮기기 안내](../guides/migration.md)를 먼저 읽어 보세요.
:::

## 요구 사항 {#requirements}

New Architecture를 켠 앱이어야 하고, React Native `>=0.88.0 <0.90.0`, React `^19.3.0`, Nitro Modules `^0.37.2`가 필요합니다.

앱이 지원할 수 있는 가장 낮은 버전은 Android API **24**와 iOS **15.1**입니다. 실제로 실행해 본 버전은 [플랫폼 지원](../reference/platforms.md)에 있습니다.

## 패키지 설치 {#add-the-packages}

::: code-group
```sh [npm]
npm install nitro-webview@0.3.2 react-native-nitro-modules
```
```sh [yarn]
yarn add nitro-webview@0.3.2 react-native-nitro-modules
```
:::

둘 가운데 한 패키지의 버전이라도 바꿨다면 네이티브 앱을 다시 빌드해서 네이티브 코드와 JavaScript의 버전을 맞추세요.

## iOS {#ios}

이 버전은 CocoaPods로 설치합니다. Nitro Modules 0.x에 Swift 패키지가 없어서 Swift Package Manager(SPM)로는 설치할 수 없습니다.

지금 React Native CLI로 새 앱을 만들면 SPM을 쓰도록 설정됩니다. 다음 명령으로 CocoaPods를 쓰는 앱을 만드세요.

```sh
npx @react-native-community/cli@latest init MyApp --skip-spm
```

이미 SPM을 쓰는 앱은 앱의 루트 폴더에서 다음 명령을 실행해 CocoaPods로 바꿉니다.

```sh
npx react-native spm deinit
bundle install
```

그다음 앱의 `ios` 폴더에서 실행합니다.

```sh
bundle exec pod install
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

## Expo {#expo}

개발 빌드(development build)가 필요합니다. **Expo Go에는 이 라이브러리의 네이티브 코드가 없어서 동작하지 않습니다.** 따로 제공하는 config plugin은 없습니다. Expo로 네이티브 프로젝트를 만든다면 권한을 앱 설정에 적고 프로젝트를 다시 만드세요. 네이티브 프로젝트를 직접 관리한다면 그 프로젝트에 적으면 됩니다. 그다음 앱을 다시 빌드합니다.

이제 [첫 WebView](./quick-start.md)를 만들어 보세요.

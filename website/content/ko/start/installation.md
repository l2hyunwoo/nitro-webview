# 설치

라이브러리와 Nitro 런타임을 설치한 뒤 네이티브 앱을 다시 빌드합니다.

::: info 버전 0.3.3
이 문서의 기준 버전은 `0.3.3`입니다. 설치한 패키지 버전과 문서를 맞추고 업그레이드 전에 [마이그레이션](../guides/migration.md)을 확인하세요.
:::

## 요구 사항 {#requirements}

0.3.3에는 New Architecture와 다음 버전이 필요합니다: React Native `>=0.88.0 <0.90.0`, React `^19.3.0`, Nitro Modules `^0.37.2`.

이 React Native 버전의 최소 배포 버전은 Android API **24**, iOS **15.1**입니다. 모든 OS·기기 조합을 검증했다는 뜻은 아닙니다. [플랫폼 지원](../reference/platforms.md)을 확인하세요.

## 패키지 설치 {#add-the-packages}

::: code-group
```sh [npm]
npm install nitro-webview@0.3.3 react-native-nitro-modules
```
```sh [yarn]
yarn add nitro-webview@0.3.3 react-native-nitro-modules
```
:::

설치한 라이브러리와 호환되는 Nitro 런타임을 선택하세요. 네이티브 바이너리와 JavaScript 패키지의 버전을 맞춰야 합니다.

## iOS {#ios}

이 버전은 CocoaPods로 연결합니다. Nitro Modules 0.x에 Swift 패키지가 없어 Swift Package Manager(SPM)는 지원하지 않습니다.

React Native 0.89로 만든 새 앱은 SPM을 기본으로 사용합니다. 앱을 만들 때 CocoaPods를 선택하세요.

```sh
npx @react-native-community/cli@latest init MyApp --skip-spm
```

이미 SPM을 쓰는 앱이라면 앱의 루트 디렉터리에서 다음 명령으로 CocoaPods로 전환합니다.

```sh
npx react-native spm deinit
bundle install
```

그다음 앱의 `ios` 디렉터리에서 실행합니다.

```sh
bundle exec pod install
```

앱을 다시 빌드하고 실행합니다. Metro 새로고침만으로 네이티브 바인딩을 설치할 수는 없습니다.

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

## Expo {#expo}

네이티브 autolinking을 사용하는 development build가 필요합니다. **Expo Go에는 이 네이티브 모듈이 없습니다.** 이 패키지는 config plugin을 제공하지 않습니다. 네이티브 프로젝트나 Expo 앱 설정에서 권한을 지정하고 필요에 따라 네이티브 앱을 다시 생성·빌드하세요.

## 코딩 에이전트 {#coding-agents}

0.3.3 다음 버전부터 `check` 명령과 설치한 버전에 맞는 [스킬](https://agentskills.io)이 들어 있습니다. 라이브러리를 쓸 때와 쓰지 말아야 할 때, 자주 하는 실수, 옮기는 방법을 담았습니다. 에이전트는 `node_modules` 안을 찾아보지 않으므로 프로젝트에 연결하세요.

```sh
npx skills sync
```

모든 의존 패키지의 스킬을 `.agents/skills`에 연결합니다. 쓰기 전에 내용을 확인하세요. 패키지를 추가하면 다시 실행하세요.

다음: [첫 WebView 렌더링](./quick-start.md).

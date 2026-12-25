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

Nitro Modules 1.0은 CocoaPods가 아니라 Swift Package Manager로 연결합니다. CocoaPods를 쓰는 앱이라면 변경 사항을 커밋한 뒤 앱에서 다음 명령으로 전환하세요.

```sh
npx react-native spm add --deintegrate
```

이 명령은 `pod deintegrate`를 실행하고 `Podfile`에서 React Native 관련 줄을 지웁니다. 전환한 뒤 패키지를 갱신할 때는 `npx react-native spm`을 실행합니다. `Podfile`을 고치지 않고 git에 커밋해 둔 새 앱이라면 처음부터 `npx react-native spm`만 실행하면 됩니다.

앱을 다시 빌드하고 실행합니다. Metro 새로고침만으로는 네이티브 바인딩이 설치되지 않습니다.

## Android {#android}

Autolinking으로 라이브러리를 등록합니다. 라이브러리나 Nitro 런타임을 추가·업그레이드했다면 Android 앱도 다시 빌드하고 설치하세요.

카메라·마이크·위치·파일 입력을 사용한다면 필요한 권한만 설정합니다. [미디어와 권한](../guides/permissions.md), [다운로드와 업로드](../guides/downloads.md)를 참고하세요.

라이브러리는 `org.mozilla.components:support-utils`를 위해 Mozilla Maven 저장소를 선언합니다.
앱에서 의존성 저장소를 중앙 관리한다면 해당 목록에 `maven { url "https://maven.mozilla.org/maven2" }`을 추가하세요.

## Expo {#expo}

네이티브 autolinking을 사용하는 development build가 필요합니다. **Expo Go에는 이 네이티브 모듈이 없습니다.** 이 패키지는 config plugin을 제공하지 않습니다. 네이티브 프로젝트나 Expo 앱 설정에서 권한을 지정하고 필요에 따라 네이티브 앱을 다시 생성·빌드하세요.

다음: [첫 WebView 렌더링](./quick-start.md).

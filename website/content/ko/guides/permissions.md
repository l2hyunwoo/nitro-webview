# 미디어와 권한

페이지가 카메라나 마이크, 위치를 쓰려면 믿을 수 있는 origin이어야 하고, 사용자도 앱에 권한을 줘야 합니다. Android에서는 믿을 origin을 앱에서 정하고, iOS에서는 시스템이 웹사이트마다 사용자에게 묻습니다. 재생 설정을 바꿔도 카메라나 마이크를 쓸 권한은 생기지 않습니다.

## Android origin 정책 {#android-origin-policy}

Android에서는 페이지의 카메라, 마이크, 위치 요청을 **기본으로 차단합니다.** 허용할 HTTP(S) origin을 정확히 적으세요.

```tsx
<NitroWebView
  source={{ uri: 'https://app.example.com' }}
  mediaCapturePermissionOrigins={['https://app.example.com']}
  geolocationPermissionOrigins={['https://app.example.com']}
/>
```

iframe이 요청하면 그 iframe의 origin이 목록에 있어야 합니다. origin은 `https://app.example.com`처럼 적습니다. 와일드카드, 사용자 이름과 비밀번호, 쿼리, `#` 뒤의 값, `/`가 아닌 경로는 쓸 수 없습니다. 잘못 적은 항목은 어떤 origin과도 맞지 않으며 오류도 나지 않습니다. 또한 HTTPS로 연 페이지처럼 브라우저가 안전하다고 보는 환경(secure context)이어야 합니다.

앱의 `AndroidManifest.xml`에는 페이지에서 쓰는 권한만 선언하세요.

```xml
<uses-permission android:name="android.permission.CAMERA" />
<uses-permission android:name="android.permission.RECORD_AUDIO" />
<uses-permission android:name="android.permission.MODIFY_AUDIO_SETTINGS" />
<uses-permission android:name="android.permission.ACCESS_COARSE_LOCATION" />
<uses-permission android:name="android.permission.ACCESS_FINE_LOCATION" />
```

마이크를 쓰려면 `RECORD_AUDIO`와 `MODIFY_AUDIO_SETTINGS`가 모두 필요합니다. 이 가운데 Android가 사용자에게 묻는 권한은 `RECORD_AUDIO`뿐입니다.

아직 허용받지 않은 권한은 페이지에서 필요할 때 라이브러리가 사용자에게 요청합니다. 그러려면 WebView를 보여 주는 액티비티가 React Native의 `PermissionAwareActivity`를 구현해야 하는데, `ReactActivity`는 이미 구현하고 있습니다. 위치는 대략적인 위치만 허용받아도 쓸 수 있습니다.

권한을 묻는 창이 떠 있는 동안에는 다른 코드에서 앱 권한을 요청하지 마세요. `ReactActivity`는 권한 요청의 결과를 한 번에 하나만 받을 수 있습니다. 그사이에 WebView에서 들어온 다른 요청은 거부될 수 있으니 사용자가 답한 뒤에 다시 요청하세요.

목록에서 origin을 빼면 그 뒤에 들어온 요청과 아직 답을 기다리는 요청을 거부합니다. **이미 켜진 카메라나 마이크는 꺼지지 않습니다.** 끄려면 페이지에서 스트림의 track을 멈추거나 WebView를 화면에서 없애세요.

## iOS 웹사이트 프롬프트 {#ios-website-prompts}

위의 두 origin prop은 iOS에서 효과가 없습니다. iOS에서는 웹사이트가 카메라나 마이크, 위치를 써도 되는지 시스템이 사용자에게 묻습니다. 페이지에서 쓰는 기능의 사용 설명을 `Info.plist`에 추가하세요.

- `NSCameraUsageDescription`
- `NSMicrophoneUsageDescription`
- `NSLocationWhenInUseUsageDescription`

사용자나 시스템이 거부하면 페이지에서 그 기능을 쓸 수 없습니다. 카메라와 마이크를 쓰려면 안전한 환경(secure context)이어야 하고, 그 iOS 버전의 WKWebView가 기능을 지원해야 합니다.

## 재생 {#playback}

`mediaPlaybackRequiresUserAction`의 기본값이 `true`이므로 사용자가 눌러야 영상과 소리가 재생됩니다. iOS에서 영상을 전체 화면이 아니라 페이지 안에서 재생하려면 `allowsInlineMediaPlayback`을 켜고 HTML의 `<video>`에도 `playsinline`을 넣으세요.

iOS에서 두 prop은 WebView를 만들 때만 적용됩니다. 나중에 바꾸려면 React `key`를 바꿔 다시 마운트하세요.

## 실제 접근 검증 {#verify-real-access}

[예제 앱](https://github.com/l2hyunwoo/nitro-webview/tree/main/example)의 **Camera / microphone / location permissions** 화면에서 확인할 수 있습니다. Android에서 허용한 origin과 허용하지 않은 origin을 각각 테스트하세요.

- 카메라와 마이크는 허용한 origin에서 실제로 영상이나 소리를 받고, 허용하지 않은 origin에서는 요청이 거부되는지 확인하세요. 장치가 없거나 시간이 초과되거나 `NotReadableError`가 발생한 것만으로는 origin 목록이 제대로 동작하는지 알 수 없습니다.
- 위치는 허용한 origin에서 좌표를 받고, 허용하지 않은 origin에서는 위치 요청이 거부되는지 확인하세요.

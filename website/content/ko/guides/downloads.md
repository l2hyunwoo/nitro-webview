# 다운로드와 업로드

페이지에서 파일을 내려받으려고 하면 `onFileDownload`로 알려 줍니다. 파일을 저장하는 일은 앱에서 해야 합니다.

## HTTP(S) 다운로드 {#http-s-downloads}

```tsx
import { NitroWebView } from '@nitro-webview/react-native'

<NitroWebView
  source={{ uri: 'https://app.example.com' }}
  onFileDownload={({ nativeEvent }) => {
    console.log(nativeEvent.url, nativeEvent.fileName)
  }}
/>
```

HTTP(S) 다운로드라면 이벤트에 파일의 URL이 들어 있고, 알 수 있을 때는 이름과 형식, 크기도 들어 있습니다. 라이브러리가 파일을 내려받거나 저장하지는 않습니다. URL을 다운로드 라이브러리에 넘기고 인증과 헤더, 리다이렉트, 저장까지 그쪽에서 처리하세요.

## Blob 다운로드 {#blob-downloads}

`blob:` 파일의 데이터는 페이지 안에만 있으므로 라이브러리가 직접 읽습니다. 다 읽으면 이벤트의 URL로 데이터를 받을 수 있습니다.

| 플랫폼 | 성공 시 `nativeEvent.url` |
| --- | --- |
| iOS | 임시 파일의 `file://` URL |
| Android | 파일의 내용을 담은 `data:` URL |

Android에서는 WebView마다 한 번에 파일 **1개**씩, 최대 **8MiB**까지 읽고 **30초**가 지나면 그만둡니다. 그사이에 시작한 다른 blob 다운로드는 실패합니다. 읽는 동안 `source`가 바뀌거나 다른 페이지로 이동해도 취소합니다. 두 플랫폼 모두 WebView를 화면에서 없애면 아직 끝나지 않은 다운로드를 취소합니다.

iOS에서 다 받은 파일은 WebView를 없앤 뒤에도 남지만, 시스템이 언제든 임시 파일을 지울 수 있습니다. 계속 쓸 파일은 영구 저장소로 옮기세요. 쓰고 버릴 파일이라면 파일과 함께 **UUID로 된 상위 폴더**도 지우세요.

blob을 받지 못하면 `onError`로 domain이 `NitroWebViewDownload`이고 code가 `-1`인 오류를 보냅니다. 페이지는 열린 상태 그대로입니다.

## 파일 입력 {#file-inputs}

페이지의 `<input type="file">`을 누르면 시스템의 파일 선택 창이 열립니다. JavaScript가 켜져 있어야 합니다. 폼을 시험할 때는 파일을 고르는 경우와 취소하는 경우를 모두 확인하세요.

iOS에서는 폼에서 사진이나 동영상을 찍거나 사진 보관함을 연다면 필요한 사용 설명을 `Info.plist`에 추가하세요.

```xml
<key>NSCameraUsageDescription</key>
<string>폼에 첨부할 사진을 촬영합니다.</string>
<key>NSPhotoLibraryUsageDescription</key>
<string>폼에 첨부할 사진을 선택합니다.</string>
<key>NSMicrophoneUsageDescription</key>
<string>동영상과 함께 오디오를 녹음합니다.</string>
```

Android에서는 라이브러리가 `${applicationId}.nitrowebview.fileprovider` FileProvider를 제공합니다. 파일 입력은 시스템 선택 창을 띄우고, `capture`가 있으면 카메라 앱도 고를 수 있게 합니다. 카메라나 미디어 권한은 필요 없습니다. 다른 기능 때문에 `CAMERA`를 선언한 앱이라면 사용자가 이 권한을 허용해야 카메라 앱으로 촬영할 수 있습니다. 파일 입력에서는 라이브러리가 이 권한을 요청하지 않습니다. [권한 가이드](./permissions.md)를 참고하세요.

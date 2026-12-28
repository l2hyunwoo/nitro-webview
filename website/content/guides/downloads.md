# Downloads and uploads

`onFileDownload` tells your app about a download in the page. Your app must save the file.

## HTTP(S) downloads

```tsx
import { NitroWebView } from '@nitro-webview/react-native'

<NitroWebView
  source={{ uri: 'https://app.example.com' }}
  onFileDownload={({ nativeEvent }) => {
    console.log(nativeEvent.url, nativeEvent.fileName)
  }}
/>
```

For an HTTP(S) download, the event has the URL of the file and, when known, its name, type, and size. The library does not download or save the file. Pass the URL to a download library, which must handle authentication, headers, redirects, and storage.

## Blob downloads

The library reads `blob:` files itself, because their data exists only in the page. The event then has a URL that contains or points to the data:

| Platform | Successful `nativeEvent.url` |
| --- | --- |
| iOS | The `file://` URL of a temporary file |
| Android | A `data:` URL that contains the file |

On Android, each WebView reads **one file at a time**, up to **8 MiB**, for at most **30 seconds**. A second blob download that starts in the meantime fails. A new `source` or a navigation cancels the read. On both platforms, unmounting the WebView cancels the downloads that are still running.

On iOS, a finished file stays after the WebView unmounts, but the system can delete temporary files at any time. Move the file to permanent storage. If you do not keep it, delete the file **and its parent directory**, which has a UUID as its name.

If a blob download fails, `onError` reports the domain `NitroWebViewDownload` and the code `-1`. The page itself stays loaded.

## File inputs

An HTML `<input type="file">` opens the system file picker. JavaScript must be on. When you test your form, both choose a file and cancel the picker.

On iOS, if your form takes photos or videos or opens the photo library, add the usage descriptions it needs to `Info.plist`:

```xml
<key>NSCameraUsageDescription</key>
<string>Take a photo to attach to your form.</string>
<key>NSPhotoLibraryUsageDescription</key>
<string>Choose a photo to attach to your form.</string>
<key>NSMicrophoneUsageDescription</key>
<string>Record audio with your video.</string>
```

On Android, the library provides a FileProvider at `${applicationId}.nitrowebview.fileprovider`. File inputs open the system picker, and inputs with `capture` also offer the camera app. They need no camera or media permission. If your app declares `CAMERA` for another feature, the user must grant it before the camera app can take a photo or video. The library does not request it for file inputs. See [permissions](./permissions.md).

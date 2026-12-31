# Media and permissions

Before a page can use the camera, microphone, or location, its origin must be trusted and the user must give your app permission. On Android, you list the trusted origins. On iOS, the system asks the user about each website. Playback settings do not grant access to the camera or microphone.

## Android origin policy

Android WebViews **deny** camera, microphone, and location requests **by default**. List the exact HTTP(S) origins that may use them:

```tsx
<NitroWebView
  source={{ uri: 'https://app.example.com' }}
  mediaCapturePermissionOrigins={['https://app.example.com']}
  geolocationPermissionOrigins={['https://app.example.com']}
/>
```

When an iframe asks, its own origin must be in the list. Write each origin like `https://app.example.com`. A wildcard, a user name or password, a query string, a fragment, or a path other than `/` makes the entry invalid. An invalid entry matches no origin, and you get no error. The page must also be a secure context, such as an HTTPS page.

In your app's `AndroidManifest.xml`, declare only the permissions that your pages use:

```xml
<uses-permission android:name="android.permission.CAMERA" />
<uses-permission android:name="android.permission.RECORD_AUDIO" />
<uses-permission android:name="android.permission.MODIFY_AUDIO_SETTINGS" />
<uses-permission android:name="android.permission.ACCESS_COARSE_LOCATION" />
<uses-permission android:name="android.permission.ACCESS_FINE_LOCATION" />
```

The microphone needs both `RECORD_AUDIO` and `MODIFY_AUDIO_SETTINGS`. Android asks the user only about the first one.

If the user has not granted a permission yet, the library asks for it when the page needs it. For this, the activity that shows the WebView must implement React Native's `PermissionAwareActivity`. `ReactActivity` already does. For location, approximate access is enough.

While this prompt is open, do not ask for another app permission from other code. `ReactActivity` can listen for only one permission request at a time. A second request from a WebView may be denied, so ask again after the user answers.

If you remove an origin from a list, its later requests and the requests that still wait for an answer are denied. **A camera or microphone stream that already runs does not stop.** To end it, stop its tracks in the page or unmount the WebView.

## iOS website prompts

The two origin props have no effect on iOS. There, the system asks the user whether a website may use the camera, microphone, or location. Add a usage description to `Info.plist` for each feature that your pages use:

- `NSCameraUsageDescription`
- `NSMicrophoneUsageDescription`
- `NSLocationWhenInUseUsageDescription`

If the user or the system denies access, the page cannot use the feature. The camera and microphone also need a secure context and an iOS version whose WKWebView supports them.

## Playback

By default, media plays only after the user taps, because `mediaPlaybackRequiresUserAction` is `true`. To play a video inside the page on iOS, set `allowsInlineMediaPlayback` and add `playsinline` to the HTML `<video>`.

On iOS, both props take effect only when the view is created. To change one, change the React `key` so that the view mounts again.

## Verify real access

The [example app](https://github.com/l2hyunwoo/nitro-webview/tree/main/example) has a **Camera / microphone / location permissions** screen. On Android, test each permission with an allowed origin and a blocked origin.

- For the camera and microphone, check that the allowed origin gets a live track. Check that the WebView denies the request from the blocked origin. A missing device, a timeout, or `NotReadableError` does not tell you whether the origin list works.
- For location, check that the allowed origin receives coordinates. Check that the WebView denies the location request from the blocked origin.

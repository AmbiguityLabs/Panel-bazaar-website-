# Panel Bazaar BD — Native Kotlin Android Boilerplate

This folder contains a self-contained Kotlin Android app that wraps your live Panel Bazaar BD storefront with:
- Native Android 8+ Notification Channels (`pb_orders`, `pb_announcements`, `pb_urgent`)
- Rich collapsed & expanded notifications (`BigTextStyle` + `BigPictureStyle`) with lock-screen privacy (`VISIBILITY_PRIVATE`) and quick Copy / Deep-Link buttons
- Firebase Cloud Messaging (`MyFirebaseMessagingService.kt`) + runtime `POST_NOTIFICATIONS` permission
- Native `WebView` with gallery/file upload chooser (`onShowFileChooser`), pull-to-refresh, and origin-restricted `window.AndroidBridge` (clipboard, haptics, share sheet, biometric lock, local notifications)

## GitHub Actions APK Build
The workflow at `.github/workflows/build-android-apk.yml` automatically builds `app-debug.apk` (and `app-release.apk` if signing secrets are configured) and uploads it as a GitHub Actions artifact.

### Optional GitHub Repository Secrets
- `WEB_APP_URL` — Overrides the default storefront URL loaded in the WebView.
- `GOOGLE_SERVICES_JSON_BASE64` — Base64-encoded `google-services.json` from Firebase Console (enables remote FCM push notifications automatically).
- `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD` — Enables signed release APK builds.

### Replacing Brand Resources
- Notification small icon (monochrome white): `app/src/main/res/drawable/ic_stat_notification.xml`
- Adaptive launcher icon: `app/src/main/res/drawable/ic_launcher_foreground.xml` and `ic_launcher_background.xml`
- App name & channel labels: `app/src/main/res/values/strings.xml`

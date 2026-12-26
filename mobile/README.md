# Phraseway for Android

Open this directory in Android Studio Ladybug Feature Drop or later with Android SDK 35 installed. Use Build → Generate Signed Bundle / APK → APK to create a release. The Gradle wrapper uses Gradle 8.10.2. Keep the signing key private and reuse it for updates.

This small launcher uses the default browser's Custom Tabs support to open the private Mumbai Cloud Run deployment. Android 8 or later and an internet connection are required. Chrome is recommended. Browsers without Custom Tabs may open a regular browser window. Signing in, video playback, storage and microphone permission are handled by the browser. No Google, database or deployment credentials are bundled.

The APK has the application ID app.phraseway.learn. If an older debug version installed with a different signing certificate causes an installation conflict, sync any unsaved activity before removing it.

Set up a manual GitHub Actions workflow that installs npm workspace dependencies, typechecks the Expo mobile app, prebuilds the Android native project in CI, builds a debug APK with Gradle, and uploads the APK as a downloadable artifact.

The workflow passes `EXPO_PUBLIC_BACKEND_URL` from a GitHub repository variable or secret when configured, defaulting to `http://10.0.2.2:3000` for Android emulator testing.

Set up a GitHub Actions workflow that installs npm workspace dependencies, typechecks the Expo mobile app, prebuilds the Android native project in CI, builds a release APK with Gradle, and uploads the APK as a downloadable tester artifact. The APK is for testing distribution; after Expo prebuild it may use default/test signing unless release signing is explicitly configured, so it is not a Play Store signing setup.

The workflow can be run manually and also runs on pushes to the `dev` branch when relevant mobile, shared package, workspace dependency, TypeScript base config, or workflow files change.

The workflow passes `EXPO_PUBLIC_BACKEND_URL` from a GitHub repository variable or secret when configured, defaulting to `http://10.0.2.2:3000` for Android emulator testing.

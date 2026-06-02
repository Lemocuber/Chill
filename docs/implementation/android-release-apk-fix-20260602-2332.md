Aligned the mobile Expo SDK 56 dependency versions with Expo install and updated the root npm lockfile.

Added a GitHub Actions post-prebuild guard that ensures Android `gradle.properties` has a populated `expo.inlineModules.watchedDirectories` property before the release APK Gradle build runs.

Added an app-local `apps/mobile/index.js` entry that imports `expo-router/entry`, and changed the mobile package `main` to `index.js`. This avoids Gradle/Metro resolving the app entry through a hoisted workspace `node_modules` path during release bundle embedding.

The tester APK workflow builds the release variant for `arm64-v8a` only and uses constrained Gradle memory settings for GitHub-hosted runners.

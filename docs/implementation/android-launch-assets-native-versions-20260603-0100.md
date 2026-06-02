# Android Launch Assets Native Versions

Audited the Expo Android path after the first GitHub-built APK launched badly on device.

Confirmed the project is using Expo SDK 56 and Expo prebuild, but Android was missing configured launcher/splash assets and mobile native dependencies had floated beyond Expo SDK 56-compatible versions.

Pinned the Android-relevant native packages to Expo SDK 56 versions, added `expo-system-ui`, added launcher/adaptive/splash assets, and wired those assets into Expo app config.

Verified Android production export and Expo Android prebuild locally. Device crash logs still need a connected Android device through `adb`.

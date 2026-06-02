# Android CI Early Build Fix

Fixed the Android APK workflow failure caused by enabling Gradle cache before Expo prebuild had generated any Gradle files.

Removed the premature Gradle cache setting and made the workflow install the Android SDK platform, build tools, and NDK versions required by React Native 0.85 before running the generated Gradle release build. Increased the job timeout to allow the first clean SDK/NDK install to finish.

Locally checked Expo config and Android prebuild in a temporary copy; local Gradle execution could not proceed because this machine has no Java runtime.

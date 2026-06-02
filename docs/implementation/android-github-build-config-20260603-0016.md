# Android GitHub Build Config

Added a manual GitHub Actions workflow that prebuilds the Expo Android project on CI and assembles an arm64-only release APK artifact.

Made the mobile backend URL configurable from Expo app config and persistently editable in Settings, so Android device testing can point at a reachable LAN backend without rebuilding every time the host IP changes.

Updated project docs to describe the workflow, the new app config path, and the backend URL override.

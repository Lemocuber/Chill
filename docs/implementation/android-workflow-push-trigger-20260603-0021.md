# Android Workflow Push Trigger

Updated the Android APK GitHub Actions workflow so pushes to `fix` and `dev` trigger an APK build, while keeping the manual workflow input for explicit backend URL builds.

Push builds now read `EXPO_PUBLIC_BACKEND_URL` from a GitHub repository variable when available and otherwise use the local default.

const backendUrl = process.env.EXPO_PUBLIC_BACKEND_URL || "http://127.0.0.1:3000";

module.exports = {
  expo: {
    name: "Chill",
    slug: "chill",
    scheme: "chill",
    version: "0.1.0",
    orientation: "portrait",
    icon: "./assets/icon.png",
    userInterfaceStyle: "light",
    newArchEnabled: true,
    assetBundlePatterns: ["**/*"],
    splash: {
      image: "./assets/splash.png",
      resizeMode: "contain",
      backgroundColor: "#F5F2EA"
    },
    extra: {
      backendUrl
    },
    android: {
      package: "dev.lemoc.chill",
      adaptiveIcon: {
        foregroundImage: "./assets/adaptive-icon.png",
        backgroundColor: "#F5F2EA"
      },
      permissions: [
        "RECORD_AUDIO",
        "MODIFY_AUDIO_SETTINGS",
        "POST_NOTIFICATIONS",
        "WAKE_LOCK",
        "FOREGROUND_SERVICE",
        "FOREGROUND_SERVICE_MICROPHONE"
      ]
    },
    web: {
      bundler: "metro",
      output: "single"
    },
    plugins: [
      "expo-router",
      [
        "expo-audio",
        {
          microphonePermission: "Chill 需要麦克风权限来监听你主动开始的家庭对话。",
          enableBackgroundRecording: true,
          enableBackgroundPlayback: false
        }
      ]
    ],
    experiments: {
      typedRoutes: true
    }
  }
};

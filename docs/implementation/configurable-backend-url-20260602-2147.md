Added a configurable Expo mobile backend URL setting.

The mobile app now persists the backend URL with AsyncStorage, resolves the current value dynamically for health checks, ASR WebSocket connections, and decision POSTs, and lets users save or reset the URL from Settings.

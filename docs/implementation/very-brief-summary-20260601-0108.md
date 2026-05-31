# Backend Cooldown And Android LAN Notes

Added backend-side alert cooldown enforcement so repeated non-none decisions inside the configured cooldown return without a user nudge and are recorded as suppressed alert events.

Documented Android LAN testing requirements: bind the backend with `HOST=0.0.0.0` and point the mobile app at `http://<computer-lan-ip>:3000`. The loopback default remains in place for safer desktop-only development.

Updated task notes to show LAN-ready mock/backend testing as unblocked while native Android microphone streaming, foreground service behavior, PCM chunks, and screen-off validation remain deferred.

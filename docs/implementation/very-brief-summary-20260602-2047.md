Updated the main-page waveform bars to be thinner and denser, and changed their active count to come from normalized microphone volume instead of alert/transcript state.

Added a lightweight audio volume event from captured PCM chunks so the UI can reflect actual input loudness. Mock mode now emits demo volume pulses for the same waveform path.

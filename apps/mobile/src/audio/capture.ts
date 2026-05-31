import { requestRecordingPermissionsAsync, setAudioModeAsync } from "expo-audio";
import { Platform } from "react-native";
import { downmixWebAudio, Pcm16Chunker } from "./pcm";

export type AudioCaptureStatus = {
  status: "permission" | "capturing" | "stopped" | "unsupported" | "error";
  detail?: string;
};

type NativeAudioBuffer = {
  data: ArrayBuffer;
  sampleRate: number;
  channels: number;
};

type NativeAudioStream = {
  start(): Promise<void>;
  stop(): void;
  addListener(eventName: string, listener: (buffer: NativeAudioBuffer) => void): { remove(): void };
};

type CaptureOptions = {
  onChunk(chunk: ArrayBuffer): void;
  onStatus(status: AudioCaptureStatus): void;
};

export type AudioCapture = {
  start(): Promise<void>;
  stop(): Promise<void>;
};

const emit = (onStatus: CaptureOptions["onStatus"], status: AudioCaptureStatus["status"], detail?: string) =>
  onStatus({ status, detail });

const createWebCapture = ({ onChunk, onStatus }: CaptureOptions): AudioCapture => {
  let stream: MediaStream | null = null;
  let context: AudioContext | null = null;
  let source: MediaStreamAudioSourceNode | null = null;
  let processor: ScriptProcessorNode | null = null;
  let sink: GainNode | null = null;
  const chunker = new Pcm16Chunker();

  return {
    async start() {
      const AudioContextCtor = window.AudioContext || (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!navigator.mediaDevices?.getUserMedia || !AudioContextCtor) {
        emit(onStatus, "unsupported", "This browser does not expose microphone PCM capture APIs.");
        throw new Error("Browser microphone PCM capture is unavailable.");
      }

      emit(onStatus, "permission", "Waiting for browser microphone permission.");
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false
        }
      });
      context = new AudioContextCtor();
      if (context.state === "suspended") await context.resume();
      chunker.reset(context.sampleRate);

      source = context.createMediaStreamSource(stream);
      processor = context.createScriptProcessor(4096, Math.max(1, source.channelCount || 1), 1);
      sink = context.createGain();
      sink.gain.value = 0;
      processor.onaudioprocess = event => {
        chunker.processFloat32(downmixWebAudio(event.inputBuffer), context?.sampleRate || 48_000).forEach(onChunk);
      };
      source.connect(processor);
      processor.connect(sink);
      sink.connect(context.destination);
      emit(onStatus, "capturing", `Web microphone streaming PCM16 mono 16 kHz chunks from ${context.sampleRate} Hz input.`);
    },
    async stop() {
      if (processor) processor.onaudioprocess = null;
      source?.disconnect();
      processor?.disconnect();
      sink?.disconnect();
      stream?.getTracks().forEach(track => track.stop());
      if (context?.state !== "closed") await context?.close();
      stream = null;
      context = null;
      source = null;
      processor = null;
      sink = null;
      emit(onStatus, "stopped", "Microphone stopped.");
    }
  };
};

const createNativeCapture = ({ onChunk, onStatus }: CaptureOptions): AudioCapture => {
  let stream: NativeAudioStream | null = null;
  let subscription: { remove(): void } | null = null;
  const chunker = new Pcm16Chunker(16_000);

  return {
    async start() {
      if (Platform.OS !== "android") {
        emit(onStatus, "unsupported", "Native streaming is currently wired for Android validation only.");
        throw new Error("Native microphone streaming is currently Android-only.");
      }

      emit(onStatus, "permission", "Waiting for Android microphone permission.");
      const permission = await requestRecordingPermissionsAsync();
      if (!permission.granted) {
        emit(onStatus, "error", "Microphone permission was denied.");
        throw new Error("Microphone permission was denied.");
      }

      await setAudioModeAsync({
        allowsRecording: true,
        allowsBackgroundRecording: true,
        playsInSilentMode: true
      });

      const { default: AudioModule } = await import("expo-audio/build/AudioModule");
      stream = new AudioModule.AudioStream({ sampleRate: 16_000, channels: 1, encoding: "int16" }) as unknown as NativeAudioStream;
      subscription = stream.addListener("audioStreamBuffer", buffer => {
        chunker.processInt16(buffer.data, buffer.sampleRate, buffer.channels).forEach(onChunk);
      });
      await stream.start();
      emit(onStatus, "capturing", "Android AudioStream is sending PCM16 mono 16 kHz chunks to the backend.");
    },
    async stop() {
      subscription?.remove();
      stream?.stop();
      subscription = null;
      stream = null;
      emit(onStatus, "stopped", "Microphone stopped.");
    }
  };
};

export const createAudioCapture = (options: CaptureOptions): AudioCapture =>
  Platform.OS === "web" ? createWebCapture(options) : createNativeCapture(options);

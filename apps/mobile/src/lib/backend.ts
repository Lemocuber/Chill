import AsyncStorage from "@react-native-async-storage/async-storage";
import type { BackendHealth } from "@chill/shared";

const backendUrlStorageKey = "chill.backendUrl";

export const defaultBackendUrl = normalizeBackendUrl(process.env.EXPO_PUBLIC_BACKEND_URL || "http://127.0.0.1:3000");

export function normalizeBackendUrl(value: string) {
  const trimmed = value.trim();
  if (!trimmed) return "";
  const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`;
  return withProtocol.replace(/\/+$/, "");
}

export function isValidBackendUrl(value: string) {
  const normalized = normalizeBackendUrl(value);
  try {
    const parsed = new URL(normalized);
    const authority = normalized.slice(parsed.protocol.length + 2).split(/[/?#]/, 1)[0];
    const portStart = authority.lastIndexOf(":");
    const rawPort = portStart >= 0 ? authority.slice(portStart + 1) : "";
    return (
      (parsed.protocol === "http:" || parsed.protocol === "https:") &&
      parsed.hostname.length > 0 &&
      parsed.search === "" &&
      parsed.hash === "" &&
      !authority.startsWith(":") &&
      (portStart < 0 || /^\d+$/.test(rawPort))
    );
  } catch {
    return false;
  }
}

export const getBackendUrl = async () => {
  const stored = await AsyncStorage.getItem(backendUrlStorageKey);
  return stored ? normalizeBackendUrl(stored) : defaultBackendUrl;
};

export const saveBackendUrl = async (value: string) => {
  const normalized = normalizeBackendUrl(value);
  if (!isValidBackendUrl(normalized)) throw new Error("Invalid backend URL");
  await AsyncStorage.setItem(backendUrlStorageKey, normalized);
  return normalized;
};

export const resetBackendUrl = async () => {
  await AsyncStorage.removeItem(backendUrlStorageKey);
  return defaultBackendUrl;
};

export const getAsrWsUrl = async (sessionId: string) => {
  const backendUrl = await getBackendUrl();
  const wsBase = backendUrl.replace(/^http/, "ws");
  return `${wsBase}/ws/asr?sessionId=${encodeURIComponent(sessionId)}`;
};

export const getBackendHealth = async (): Promise<BackendHealth | null> => {
  try {
    const backendUrl = await getBackendUrl();
    const response = await fetch(`${backendUrl}/health`);
    if (!response.ok) return null;
    return (await response.json()) as BackendHealth;
  } catch {
    return null;
  }
};

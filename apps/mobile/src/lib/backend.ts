import type { BackendHealth } from "@chill/shared";
import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants from "expo-constants";

const backendUrlKey = "chill.backendUrl";
const configuredBackendUrl =
  typeof Constants.expoConfig?.extra?.backendUrl === "string" ? Constants.expoConfig.extra.backendUrl : undefined;
const fallbackBackendUrl = "http://127.0.0.1:3000";

export const normalizeBackendUrl = (value: string) => {
  const trimmed = value.trim();
  if (!trimmed) return "";
  return (/^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`).replace(/\/+$/, "");
};

const defaultBackendUrl = normalizeBackendUrl(process.env.EXPO_PUBLIC_BACKEND_URL || configuredBackendUrl || fallbackBackendUrl);

let cachedBackendUrl = defaultBackendUrl;
let loaded = false;
let loading: Promise<string> | null = null;

export const getDefaultBackendUrl = () => defaultBackendUrl;
export const getCachedBackendUrl = () => cachedBackendUrl;

export const loadBackendUrl = async () => {
  if (loaded) return cachedBackendUrl;
  loading ||= AsyncStorage.getItem(backendUrlKey).then(value => {
    cachedBackendUrl = value ? normalizeBackendUrl(value) || defaultBackendUrl : defaultBackendUrl;
    loaded = true;
    return cachedBackendUrl;
  });
  return loading;
};

export const setBackendUrl = async (value: string) => {
  const next = normalizeBackendUrl(value);
  if (!next) throw new Error("Backend URL is empty.");
  cachedBackendUrl = next;
  loaded = true;
  await AsyncStorage.setItem(backendUrlKey, next);
  return next;
};

export const resetBackendUrl = async () => {
  cachedBackendUrl = defaultBackendUrl;
  loaded = true;
  await AsyncStorage.removeItem(backendUrlKey);
  return cachedBackendUrl;
};

export const backendUrl = loadBackendUrl;

export const asrWsUrl = async (sessionId: string) => {
  const backendUrl = await loadBackendUrl();
  const wsBase = backendUrl.replace(/^http/, "ws");
  return `${wsBase}/ws/asr?sessionId=${encodeURIComponent(sessionId)}`;
};

export const getBackendHealth = async (targetUrl?: string): Promise<BackendHealth | null> => {
  try {
    const backendUrl = targetUrl ? normalizeBackendUrl(targetUrl) : await loadBackendUrl();
    const response = await fetch(`${backendUrl}/health`);
    if (!response.ok) return null;
    return (await response.json()) as BackendHealth;
  } catch {
    return null;
  }
};

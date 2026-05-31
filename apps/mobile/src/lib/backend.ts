import type { BackendHealth } from "@chill/shared";

export const backendUrl = (process.env.EXPO_PUBLIC_BACKEND_URL || "http://127.0.0.1:3000").replace(/\/$/, "");

export const asrWsUrl = (sessionId: string) => {
  const wsBase = backendUrl.replace(/^http/, "ws");
  return `${wsBase}/ws/asr?sessionId=${encodeURIComponent(sessionId)}`;
};

export const getBackendHealth = async (): Promise<BackendHealth | null> => {
  try {
    const response = await fetch(`${backendUrl}/health`);
    if (!response.ok) return null;
    return (await response.json()) as BackendHealth;
  } catch {
    return null;
  }
};

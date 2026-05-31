import { mkdir, appendFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { appConfig } from "./config.js";

export const sessionPath = (sessionId: string, ...parts: string[]) =>
  path.join(appConfig.dataDir, "sessions", sessionId, ...parts);

export const ensureSession = async (sessionId: string) => {
  await mkdir(sessionPath(sessionId, "audio"), { recursive: true });
  await writeFile(
    sessionPath(sessionId, "session.json"),
    JSON.stringify({ sessionId, createdAt: new Date().toISOString(), retention: "always_on" }, null, 2),
    { flag: "wx" }
  ).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "EEXIST") throw error;
  });
};

export const appendJsonl = async (sessionId: string, file: string, value: unknown) => {
  await ensureSession(sessionId);
  await appendFile(sessionPath(sessionId, file), `${JSON.stringify(value)}\n`);
};

export const appendBinary = async (sessionId: string, file: string, value: Buffer) => {
  await ensureSession(sessionId);
  await appendFile(sessionPath(sessionId, file), value);
};

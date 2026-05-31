import { getBackendHealth } from "@/lib/backend";
import { BackendChillPipeline } from "./backendPipeline";
import { MockChillPipeline } from "./mockPipeline";
import type { ChillPipeline } from "./types";

export const createPipeline = async (): Promise<ChillPipeline> => {
  const health = await getBackendHealth();
  return health?.ok ? new BackendChillPipeline() : new MockChillPipeline();
};

export type { ChillPipeline } from "./types";

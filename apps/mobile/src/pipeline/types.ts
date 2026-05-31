import type { PipelineEvent } from "@chill/shared";

export type PipelineListener = (event: PipelineEvent) => void;

export type ChillPipeline = {
  start(): Promise<void>;
  stop(): Promise<void>;
  subscribe(listener: PipelineListener): () => void;
};

import type {
  VideoGenerationRecord,
  VideoModelChoice,
  VideoSystemStatus,
  WanCustomLoraSpec,
} from "../types/video";

const API_BASE =
  (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/+$/, "") ??
  "http://localhost:4000";

async function requestJson<T>(path: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  const body = (await res.json()) as {
    status?: string;
    message?: string;
    data?: T;
  };
  if (!res.ok || body.status === "error") {
    throw new Error(body.message ?? `Request failed (${res.status})`);
  }
  return body.data as T;
}

export function getVideoStatus(): Promise<VideoSystemStatus> {
  return requestJson<VideoSystemStatus>("/api/video-generations/status");
}

export function getShotVideoGenerations(
  shotId: string,
): Promise<VideoGenerationRecord[]> {
  return requestJson<VideoGenerationRecord[]>(
    `/api/video-generations/shot/${encodeURIComponent(shotId)}`,
  );
}

export function generateShotVideo(
  shotId: string,
  payload: {
    videoModel: VideoModelChoice;
    promptOverride?: string;
    videoSeed?: number;
    wanOptions?: {
      mode?: "t2v" | "i2v";
      negativePrompt?: string;
      steps?: number;
      cfg?: number;
      samplerName?: string;
      scheduler?: string;
      shift?: number;
      customLoras?: WanCustomLoraSpec[];
    };
    wan14bOptions?: {
      mode?: "i2v" | "fflf";
      negativePrompt?: string;
      width?: number;
      height?: number;
      frames?: number;
      fps?: number;
      steps?: number;
      cfg?: number;
      samplerName?: string;
      scheduler?: string;
      shift?: number;
    };
  },
) {
  return requestJson(
    `/api/video-generations/shots/${encodeURIComponent(shotId)}/generate`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    },
  );
}

export function getVideoMediaUrl(relativePath: string): string {
  return `${API_BASE}/api/video-generations/media?path=${encodeURIComponent(relativePath)}`;
}

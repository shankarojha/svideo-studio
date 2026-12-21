import type {
  FrameType,
  ImageGenerationRecord,
  ImageModelFamily,
  ImageSystemStatus,
  ShotImageConfig,
  ShotImageOverview,
} from "../types/image";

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

export function getImageStatus(): Promise<ImageSystemStatus> {
  return requestJson<ImageSystemStatus>("/api/images/status");
}

export function getShotImageOverview(shotId: string): Promise<ShotImageOverview> {
  return requestJson<ShotImageOverview>(`/api/images/shots/${encodeURIComponent(shotId)}`);
}

export function updateShotImageConfig(
  shotId: string,
  patch: Partial<ShotImageConfig>,
): Promise<ShotImageConfig> {
  return requestJson<ShotImageConfig>(
    `/api/images/shots/${encodeURIComponent(shotId)}/config`,
    {
      method: "PATCH",
      body: JSON.stringify(patch),
    },
  );
}

export function deriveShotFramePrompts(
  shotId: string,
  payload: {
    sceneDescription: string;
    characterAppearance?: string;
    clothing?: string;
    environment?: string;
    lighting?: string;
    weather?: string;
    cameraPerspective?: string;
    artDirection?: string;
    colorGrading?: string;
    sceneObjects?: string;
    firstStateAction?: string;
    lastStateOutcome?: string;
    saveToShot?: boolean;
  },
): Promise<{
  firstFramePrompt: string;
  lastFramePrompt: string;
  negativePrompt: string;
}> {
  return requestJson(`/api/images/shots/${encodeURIComponent(shotId)}/derive-prompts`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function generateFrameImage(
  shotId: string,
  payload: {
    frameType: FrameType;
    modelId?: ImageModelFamily;
    promptOverride?: string;
    negativePromptOverride?: string;
    width?: number;
    height?: number;
    seed?: number;
    steps?: number;
    cfgScale?: number;
  },
): Promise<ImageGenerationRecord> {
  return requestJson<ImageGenerationRecord>(
    `/api/images/shots/${encodeURIComponent(shotId)}/generate`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    },
  );
}

export function uploadReplacementFrame(
  shotId: string,
  payload: {
    frameType: FrameType;
    imageBase64: string;
    filename?: string;
    approve?: boolean;
  },
): Promise<ImageGenerationRecord> {
  return requestJson<ImageGenerationRecord>(
    `/api/images/shots/${encodeURIComponent(shotId)}/upload`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    },
  );
}

export function activateFrameGeneration(
  shotId: string,
  generationId: string,
  approve?: boolean,
): Promise<ImageGenerationRecord> {
  return requestJson<ImageGenerationRecord>(
    `/api/images/shots/${encodeURIComponent(shotId)}/activate`,
    {
      method: "POST",
      body: JSON.stringify({ generationId, approve }),
    },
  );
}

export function runSequentialShotPipeline(
  shotId: string,
  payload: {
    runImages?: boolean;
    runVideo?: boolean;
    requireApprovedFrames?: boolean;
  },
) {
  return requestJson(`/api/images/shots/${encodeURIComponent(shotId)}/run-pipeline`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function getImageMediaUrl(relativePath: string): string {
  return `${API_BASE}/api/images/media?path=${encodeURIComponent(relativePath)}`;
}

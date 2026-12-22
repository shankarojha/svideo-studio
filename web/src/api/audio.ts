import type {
  AudioGenerationRecord,
  AudioSystemStatus,
  AudioTrackType,
  GeneratedSubtitlesResult,
  ShotAudioConfig,
  ShotAudioOverview,
  SubtitleMode,
} from "../types/audio";

const API_BASE =
  (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/+$/, "") ??
  "http://localhost:4000";

async function requestJson<T>(
  path: string,
  options?: RequestInit,
): Promise<T> {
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

export function getAudioStatus(): Promise<AudioSystemStatus> {
  return requestJson<AudioSystemStatus>("/api/audio/status");
}

export function getShotAudioOverview(shotId: string): Promise<ShotAudioOverview> {
  return requestJson<ShotAudioOverview>(`/api/audio/shots/${encodeURIComponent(shotId)}`);
}

export function updateShotAudioConfig(
  shotId: string,
  patch: Partial<ShotAudioConfig>,
): Promise<ShotAudioConfig> {
  return requestJson<ShotAudioConfig>(
    `/api/audio/shots/${encodeURIComponent(shotId)}/config`,
    {
      method: "PATCH",
      body: JSON.stringify(patch),
    },
  );
}

export function generateShotAudio(
  shotId: string,
  payload: {
    audioType: AudioTrackType;
    promptOverride?: string;
    voiceOverride?: string;
    speedOverride?: number;
    conditionOnVideo?: boolean;
  },
): Promise<AudioGenerationRecord> {
  return requestJson<AudioGenerationRecord>(
    `/api/audio/shots/${encodeURIComponent(shotId)}/generate`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    },
  );
}

export function mixShotAudio(shotId: string): Promise<{
  relativePath: string;
  durationMs: number;
  trackCount: number;
}> {
  return requestJson(`/api/audio/shots/${encodeURIComponent(shotId)}/mix`, {
    method: "POST",
    body: JSON.stringify({ normalize: true }),
  });
}

export function generateShotSubtitles(
  shotId: string,
  payload?: { text?: string; durationMs?: number; offsetMs?: number },
): Promise<GeneratedSubtitlesResult> {
  return requestJson(`/api/audio/shots/${encodeURIComponent(shotId)}/subtitles`, {
    method: "POST",
    body: JSON.stringify(payload ?? {}),
  });
}

export function muxShotAudio(
  shotId: string,
  options?: {
    audioPath?: string;
    subtitlePath?: string;
    subtitleMode?: SubtitleMode;
    subtitleLanguage?: string;
    autoGenerateSubtitles?: boolean;
  },
): Promise<{
  relativePath: string;
  durationMs: number;
  subtitleMode?: SubtitleMode;
  relativeSubtitlePath?: string;
}> {
  return requestJson(`/api/audio/shots/${encodeURIComponent(shotId)}/mux`, {
    method: "POST",
    body: JSON.stringify(options ?? {}),
  });
}

export function getAudioMediaUrl(relativePath: string): string {
  return `${API_BASE}/api/audio/media?path=${encodeURIComponent(relativePath)}`;
}

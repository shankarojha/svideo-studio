export interface ProjectRecord {
  id: string;
  name: string;
  description: string | null;
  default_video_mode: "fflf" | "i2v";
  created_at: string;
}

export interface ShotRecord {
  id: string;
  project_id: string;
  shot_number: number;
  video_prompt: string | null;
  video_mode: "fflf" | "i2v" | null;
  duration_seconds: number;
  status: string;
}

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

export function getProjects(): Promise<ProjectRecord[]> {
  return requestJson<ProjectRecord[]>("/api/projects");
}

export function createProject(payload: {
  name: string;
  description?: string;
  default_video_mode?: "fflf" | "i2v";
}): Promise<ProjectRecord> {
  return requestJson<ProjectRecord>("/api/projects", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function getShotsByProject(projectId: string): Promise<ShotRecord[]> {
  return requestJson<ShotRecord[]>(
    `/api/shots/project/${encodeURIComponent(projectId)}`,
  );
}

export function createShot(payload: {
  project_id: string;
  shot_number: number;
  video_prompt: string;
  duration_seconds?: number;
  video_mode?: "fflf" | "i2v";
}): Promise<ShotRecord> {
  return requestJson<ShotRecord>("/api/shots", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

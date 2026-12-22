export type VideoModelChoice = "ltxv" | "wan22_ti2v_5b" | "wan22_14b_i2v";

export interface WanCustomLoraSpec {
  enabled: boolean;
  loraName: string;
  strength: number;
}

export interface VideoModelInfo {
  id: VideoModelChoice;
  label: string;
  modes: string[];
  available: boolean;
  supportsLoras: boolean;
  maxCustomLoras?: number;
  speedLoraSupported?: boolean;
  speedLoraReason?: string;
  missingRequirements?: string[];
  defaults?: {
    width: number;
    height: number;
    frames: number;
    fps: number;
    steps: number;
    cfg: number;
    samplerName: string;
    scheduler: string;
    shift: number;
  };
}

export interface VideoSystemStatus {
  comfyuiReachable: boolean;
  defaultModel: VideoModelChoice;
  lifecycle: {
    loadedModel: string | null;
    phase: string;
    lastError: string | null;
  };
  memory: {
    systemRamTotalMb: number;
    systemRamFreeMb: number;
    gpuName: string | null;
    vramTotalMb: number | null;
    vramFreeMb: number | null;
    comfyuiReachable: boolean;
  } | null;
  models: VideoModelInfo[];
  installedLorasAll: string[];
  compatibleWanLoras: string[];
}

export interface VideoGenerationRecord {
  id: string;
  shot_id: string;
  prompt: string;
  generation_mode: string;
  model_name: string | null;
  output_video_path: string | null;
  width: number | null;
  height: number | null;
  fps: number | null;
  duration_seconds: number | null;
  status: string;
  error_message: string | null;
  generation_time_ms: number | null;
  created_at: string;
}

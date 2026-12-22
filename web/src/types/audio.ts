export type AudioTrackType = "ambience" | "sfx" | "dialogue" | "music";

export interface ShotAudioConfig {
  generateAmbience: boolean;
  generateSfx: boolean;
  generateDialogue: boolean;
  generateMusic: boolean;
  ambiencePrompt: string | null;
  sfxPrompt: string | null;
  dialogueText: string | null;
  dialogueVoice: string | null;
  dialogueSpeed: number;
  musicPrompt: string | null;
  audioVolume: number;
  ambienceVolume: number;
  sfxVolume: number;
  dialogueVolume: number;
  musicVolume: number;
}

export interface AudioGenerationRecord {
  id: string;
  shot_id: string;
  audio_type: AudioTrackType;
  model_name: string;
  prompt: string;
  model_config: Record<string, unknown> | null;
  file_path: string | null;
  duration_ms: number | null;
  status: "queued" | "running" | "completed" | "failed" | "cancelled";
  error_message: string | null;
  created_at: string;
}

export interface KokoroVoiceInfo {
  id: string;
  name: string;
  langCode: string;
  language: string;
  gender: "female" | "male";
}

export interface AudioModelAvailability {
  id: string;
  name: string;
  supportedTypes: AudioTrackType[];
  enabled: boolean;
  available: boolean;
  rocmCompatible: boolean;
  requiresCpuOffload: boolean;
  cpuOffloadEnabled: boolean;
  reason?: string;
  configSummary: Record<string, unknown>;
}

export interface AudioSystemStatus {
  lifecycle: {
    loadedModel: string | null;
    phase: string;
    activeJobId: string | null;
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
  requireGpu: boolean;
  models: AudioModelAvailability[];
  kokoroVoices: KokoroVoiceInfo[];
  kokoroSupportedLanguages: string[];
  bengaliSupported: boolean;
}

export type SubtitleMode = "none" | "soft" | "burn";

export interface SubtitleCue {
  startMs: number;
  endMs: number;
  text: string;
}

export interface GeneratedSubtitlesResult {
  relativeSrtPath: string;
  relativeVttPath: string;
  srtContent: string;
  vttContent: string;
  cues: SubtitleCue[];
}

export interface ShotAudioOverview {
  shotId: string;
  projectId: string;
  shotNumber: number;
  durationSeconds: number;
  config: ShotAudioConfig;
  generations: AudioGenerationRecord[];
}

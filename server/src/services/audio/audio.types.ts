export type AudioTrackType = "ambience" | "sfx" | "dialogue" | "music";

export type AudioGenerationStatus =
    | "queued"
    | "running"
    | "completed"
    | "failed"
    | "cancelled";

export type ManagedModelId =
    | "sdxl"
    | "sd15"
    | "flux_schnell"
    | "ltxv"
    | "wan22_ti2v_5b"
    | "wan22_14b_i2v"
    | "mmaudio"
    | "kokoro"
    | "acestep";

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

export interface AudioGenerationRequest {
    generationId: string;
    projectId: string;
    shotId: string;
    shotNumber: number;
    audioType: AudioTrackType;
    prompt: string;
    durationSeconds: number;
    outputPath: string;
    videoPath?: string | null;
    voice?: string | null;
    speed?: number | null;
    seed?: number | null;
    negativePrompt?: string | null;
    modelConfig?: Record<string, unknown>;
    signal?: AbortSignal;
}

export interface AudioGenerationResult {
    outputPath: string;
    durationMs: number;
    modelName: string;
    modelConfig: Record<string, unknown>;
    device: string;
    peakVramMb?: number | null;
    peakRamMb?: number | null;
}

export interface AudioModelAvailability {
    id: ManagedModelId;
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

export interface AudioGenerationAdapter {
    readonly id: ManagedModelId;
    readonly name: string;
    readonly supportedTypes: readonly AudioTrackType[];

    getAvailability(): Promise<AudioModelAvailability>;

    generate(request: AudioGenerationRequest): Promise<AudioGenerationResult>;

    unload(): Promise<void>;
}

export interface KokoroVoiceInfo {
    id: string;
    name: string;
    langCode: string;
    language: string;
    gender: "female" | "male";
}

export interface MemorySnapshot {
    capturedAt: string;
    systemRamTotalMb: number;
    systemRamFreeMb: number;
    gpuName: string | null;
    vramTotalMb: number | null;
    vramFreeMb: number | null;
    comfyuiReachable: boolean;
}

export interface AudioMixTrackInput {
    audioType: AudioTrackType;
    filePath: string;
    volume: number;
    offsetMs?: number;
    fadeInMs?: number;
    fadeOutMs?: number;
}

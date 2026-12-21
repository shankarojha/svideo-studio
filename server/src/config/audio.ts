import path from "node:path";

const parsePositiveInt = (
    value: string | undefined,
    fallback: number,
): number => {
    if (!value) return fallback;
    const parsed = Number(value);
    return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
};

const parseBoolean = (
    value: string | undefined,
    fallback: boolean,
): boolean => {
    if (value === undefined) return fallback;
    const normalized = value.trim().toLowerCase();
    if (normalized === "true" || normalized === "1") return true;
    if (normalized === "false" || normalized === "0") return false;
    return fallback;
};

export interface AudioPipelineConfig {
    storageRoot: string;
    ffmpegBin: string;
    ffprobeBin: string;
    requireGpu: boolean;
    cleanupTimeoutMs: number;
    cleanupPollIntervalMs: number;
    defaultPythonBin: string;
    mmaudio: {
        enabled: boolean;
        pythonBin: string;
        repoDir: string;
        modelDir: string;
        variant: string;
        steps: number;
        cfgStrength: number;
        timeoutMs: number;
    };
    kokoro: {
        enabled: boolean;
        pythonBin: string;
        modelDir: string;
        defaultVoice: string;
        defaultLangCode: string;
        timeoutMs: number;
    };
    acestep: {
        enabled: boolean;
        pythonBin: string;
        repoDir: string;
        modelDir: string;
        modelTier: string;
        allowCpuOffload: boolean;
        timeoutMs: number;
    };
}

const defaultStorageRoot = path.resolve(process.cwd(), "..");
const defaultPythonBin = process.env.AUDIO_PYTHON_BIN ?? "python3";

export const audioConfig: AudioPipelineConfig = {
    storageRoot: process.env.AUDIO_STORAGE_ROOT ?? defaultStorageRoot,
    ffmpegBin: process.env.FFMPEG_BIN ?? "ffmpeg",
    ffprobeBin: process.env.FFPROBE_BIN ?? "ffprobe",
    // Strict ROCm GPU policy: never silently fall back to CPU.
    requireGpu: parseBoolean(process.env.AUDIO_REQUIRE_GPU, true),
    cleanupTimeoutMs: parsePositiveInt(process.env.AUDIO_CLEANUP_TIMEOUT_MS, 30_000),
    cleanupPollIntervalMs: parsePositiveInt(process.env.AUDIO_CLEANUP_POLL_MS, 250),
    defaultPythonBin,

    mmaudio: {
        enabled: parseBoolean(process.env.MMAUDIO_ENABLED, false),
        pythonBin: process.env.MMAUDIO_PYTHON_BIN ?? defaultPythonBin,
        repoDir: process.env.MMAUDIO_REPO_DIR ?? "",
        modelDir: process.env.MMAUDIO_MODEL_DIR ?? "",
        variant: process.env.MMAUDIO_VARIANT ?? "large_44k_v2",
        steps: parsePositiveInt(process.env.MMAUDIO_STEPS, 25),
        cfgStrength: Number(process.env.MMAUDIO_CFG_STRENGTH ?? 4.5),
        timeoutMs: parsePositiveInt(process.env.MMAUDIO_TIMEOUT_MS, 10 * 60 * 1000),
    },

    kokoro: {
        enabled: parseBoolean(process.env.KOKORO_ENABLED, false),
        pythonBin: process.env.KOKORO_PYTHON_BIN ?? defaultPythonBin,
        modelDir: process.env.KOKORO_MODEL_DIR ?? "",
        defaultVoice: process.env.KOKORO_DEFAULT_VOICE ?? "af_heart",
        defaultLangCode: process.env.KOKORO_DEFAULT_LANG ?? "a",
        timeoutMs: parsePositiveInt(process.env.KOKORO_TIMEOUT_MS, 5 * 60 * 1000),
    },

    acestep: {
        // Optional & future-ready; CPU offloading is disabled by default.
        enabled: parseBoolean(process.env.ACE_STEP_ENABLED, false),
        pythonBin: process.env.ACE_STEP_PYTHON_BIN ?? defaultPythonBin,
        repoDir: process.env.ACE_STEP_REPO_DIR ?? "",
        modelDir: process.env.ACE_STEP_MODEL_DIR ?? "",
        modelTier: process.env.ACE_STEP_MODEL_TIER ?? "2b_turbo",
        allowCpuOffload: parseBoolean(process.env.ACE_STEP_ALLOW_CPU_OFFLOAD, false),
        timeoutMs: parsePositiveInt(process.env.ACE_STEP_TIMEOUT_MS, 15 * 60 * 1000),
    },
};

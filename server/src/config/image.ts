import path from "node:path";

export type ImageModelFamily = "sdxl" | "sd15" | "flux_schnell";

export interface ImageModelProfile {
    id: ImageModelFamily;
    label: string;
    checkpointEnvVar: string;
    defaultCheckpointName: string;
    configuredCheckpoint: string;
    defaultWidth: number;
    defaultHeight: number;
    defaultSteps: number;
    defaultCfgScale: number;
    estimatedVramGb: string;
    rocmStatus: "compatible" | "experimental_untested";
    requiresCpuOffload: boolean;
    supportedByHardware: boolean;
    notes: string;
}

export interface ImagePipelineConfig {
    storageRoot: string;
    requireGpu: boolean;
    defaultModelId: ImageModelFamily;
    models: ImageModelProfile[];
}

const parsePositiveInt = (value: string | undefined, fallback: number): number => {
    if (!value) return fallback;
    const parsed = Number(value);
    return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
};

const parsePositiveNumber = (value: string | undefined, fallback: number): number => {
    if (!value) return fallback;
    const parsed = Number(value);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
};

const parseBoolean = (value: string | undefined, fallback: boolean): boolean => {
    if (value === undefined) return fallback;
    const norm = value.trim().toLowerCase();
    if (norm === "true" || norm === "1") return true;
    if (norm === "false" || norm === "0") return false;
    return fallback;
};

const defaultStorageRoot = path.resolve(process.cwd(), "..");

export const imageConfig: ImagePipelineConfig = {
    storageRoot: process.env.IMAGE_STORAGE_ROOT ?? defaultStorageRoot,
    requireGpu: parseBoolean(process.env.IMAGE_REQUIRE_GPU, true),
    defaultModelId:
        (process.env.IMAGE_DEFAULT_MODEL as ImageModelFamily | undefined) ?? "sdxl",
    models: [
        {
            id: "sdxl",
            label: "SDXL 1.0 (Recommended for 16 GB ROCm)",
            checkpointEnvVar: "IMAGE_SDXL_CHECKPOINT",
            defaultCheckpointName: "sd_xl_base_1.0.safetensors",
            configuredCheckpoint:
                process.env.IMAGE_SDXL_CHECKPOINT ?? "sd_xl_base_1.0.safetensors",
            defaultWidth: parsePositiveInt(process.env.IMAGE_SDXL_WIDTH, 1024),
            defaultHeight: parsePositiveInt(process.env.IMAGE_SDXL_HEIGHT, 1024),
            defaultSteps: parsePositiveInt(process.env.IMAGE_SDXL_STEPS, 25),
            defaultCfgScale: parsePositiveNumber(process.env.IMAGE_SDXL_CFG, 6.5),
            estimatedVramGb: "~6.5-8.5 GB",
            rocmStatus: "compatible",
            requiresCpuOffload: false,
            supportedByHardware: true,
            notes:
                "Fits within 12 GB usable VRAM alongside GNOME Shell (--reserve-vram 4.0) without CPU offloading.",
        },
        {
            id: "sd15",
            label: "SD 1.5 (Lightweight / Fast Draft)",
            checkpointEnvVar: "IMAGE_SD15_CHECKPOINT",
            defaultCheckpointName: "v1-5-pruned-emaonly.safetensors",
            configuredCheckpoint:
                process.env.IMAGE_SD15_CHECKPOINT ?? "v1-5-pruned-emaonly.safetensors",
            defaultWidth: parsePositiveInt(process.env.IMAGE_SD15_WIDTH, 512),
            defaultHeight: parsePositiveInt(process.env.IMAGE_SD15_HEIGHT, 768),
            defaultSteps: parsePositiveInt(process.env.IMAGE_SD15_STEPS, 25),
            defaultCfgScale: parsePositiveNumber(process.env.IMAGE_SD15_CFG, 7.0),
            estimatedVramGb: "~3.0-4.5 GB",
            rocmStatus: "compatible",
            requiresCpuOffload: false,
            supportedByHardware: true,
            notes:
                "Very low VRAM footprint; suitable for fast iteration on 16 GB VRAM / 16 GB RAM.",
        },
        {
            id: "flux_schnell",
            label: "FLUX.1 schnell (Experimental — Heavy for 16 GB RAM/VRAM)",
            checkpointEnvVar: "IMAGE_FLUX_SCHNELL_CHECKPOINT",
            defaultCheckpointName: "flux1-schnell-fp8.safetensors",
            configuredCheckpoint:
                process.env.IMAGE_FLUX_SCHNELL_CHECKPOINT ?? "flux1-schnell-fp8.safetensors",
            defaultWidth: parsePositiveInt(process.env.IMAGE_FLUX_WIDTH, 1024),
            defaultHeight: parsePositiveInt(process.env.IMAGE_FLUX_HEIGHT, 1024),
            defaultSteps: parsePositiveInt(process.env.IMAGE_FLUX_STEPS, 4),
            defaultCfgScale: parsePositiveNumber(process.env.IMAGE_FLUX_CFG, 1.0),
            estimatedVramGb: "~12-24 GB (fp8/bf16 + T5)",
            rocmStatus: "experimental_untested",
            requiresCpuOffload: true,
            supportedByHardware: parseBoolean(process.env.IMAGE_FLUX_SCHNELL_ENABLED, false),
            notes:
                "Disabled by default: bf16 (~23 GB) exceeds 16 GB VRAM and fp8 + T5 risks RAM/VRAM pressure with --reserve-vram 4.0. Enable IMAGE_FLUX_SCHNELL_ENABLED=true only after testing on your hardware.",
        },
    ],
};

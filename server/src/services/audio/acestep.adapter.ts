import fs from "node:fs";

import { audioConfig } from "../../config/audio.js";
import { AppError } from "../../utils/app-error.js";
import type {
    AudioGenerationAdapter,
    AudioGenerationRequest,
    AudioGenerationResult,
    AudioModelAvailability,
} from "./audio.types.js";

/**
 * Optional, future-ready adapter for ACE-Step 1.5 music generation.
 *
 * Hardware assessment (RX 9060 XT 16 GB VRAM / 16 GB RAM):
 * - XL (4B DiT) requires aggressive CPU offloading at 16 GB VRAM.
 * - 2B Turbo + 0.6B/1.7B LM is tighter on RAM when combined with GNOME Shell,
 *   and ROCm builds often need patches for vector_quantize_pytorch/torchao.
 * - Therefore this module stays disabled and CPU offloading stays OFF by default.
 */
export class ACEStepAdapter implements AudioGenerationAdapter {
    readonly id = "acestep" as const;
    readonly name = "ACE-Step 1.5 (Optional)";
    readonly supportedTypes = ["music"] as const;

    async getAvailability(): Promise<AudioModelAvailability> {
        const cfg = audioConfig.acestep;
        const hasRepo = Boolean(cfg.repoDir && fs.existsSync(cfg.repoDir));
        const hasModelDir = Boolean(cfg.modelDir && fs.existsSync(cfg.modelDir));

        const requiresCpuOffload = cfg.modelTier.toLowerCase().includes("xl");

        let reason: string | undefined;
        if (!cfg.enabled) {
            reason =
                "Optional module disabled by default (ACE_STEP_ENABLED=false). " +
                "At 16 GB VRAM / 16 GB RAM, ACE-Step 1.5 XL requires CPU offloading " +
                "and ROCm dependencies may require patching.";
        } else if (!hasRepo || !hasModelDir) {
            reason = "ACE_STEP_REPO_DIR or ACE_STEP_MODEL_DIR is not configured.";
        } else if (requiresCpuOffload && !cfg.allowCpuOffload) {
            reason =
                "ACE-Step XL tier requires CPU offloading on 16 GB VRAM, " +
                "which is disabled by default (set ACE_STEP_ALLOW_CPU_OFFLOAD=true explicitly to allow).";
        } else {
            reason =
                "ACE-Step 1.5 runner is registered as a future-ready adapter. " +
                "Complete local ROCm verification before enabling music generation.";
        }

        return {
            id: this.id,
            name: this.name,
            supportedTypes: [...this.supportedTypes],
            enabled: cfg.enabled,
            available: false,
            rocmCompatible: false,
            requiresCpuOffload,
            cpuOffloadEnabled: cfg.allowCpuOffload,
            reason,
            configSummary: {
                modelTier: cfg.modelTier,
                allowCpuOffload: cfg.allowCpuOffload,
                repoConfigured: hasRepo,
                modelDirConfigured: hasModelDir,
                estimatedVramGb: requiresCpuOffload ? "16-24+ GB (needs CPU offload)" : "8-16 GB (2B Turbo)",
            },
        };
    }

    async generate(_request: AudioGenerationRequest): Promise<AudioGenerationResult> {
        const availability = await this.getAvailability();
        throw new AppError(
            availability.reason ?? "ACE-Step 1.5 music generation is not enabled on this system.",
            503,
        );
    }

    async unload(): Promise<void> {
        // No-op until ROCm worker is enabled.
    }
}

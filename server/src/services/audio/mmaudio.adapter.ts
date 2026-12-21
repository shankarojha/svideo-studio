import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { audioConfig } from "../../config/audio.js";
import { AppError } from "../../utils/app-error.js";
import { runSubprocess } from "./subprocess.utils.js";
import type {
    AudioGenerationAdapter,
    AudioGenerationRequest,
    AudioGenerationResult,
    AudioModelAvailability,
} from "./audio.types.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const WORKER_SCRIPT = path.resolve(
    __dirname,
    "../../../scripts/audio/run_mmaudio.py",
);

export class MMAudioAdapter implements AudioGenerationAdapter {
    readonly id = "mmaudio" as const;
    readonly name = "MMAudio";
    readonly supportedTypes = ["ambience", "sfx"] as const;

    async getAvailability(): Promise<AudioModelAvailability> {
        const cfg = audioConfig.mmaudio;
        const hasRepo = Boolean(cfg.repoDir && fs.existsSync(cfg.repoDir));
        const hasModelDir = Boolean(cfg.modelDir && fs.existsSync(cfg.modelDir));
        const hasWorker = fs.existsSync(WORKER_SCRIPT);

        let reason: string | undefined;
        if (!cfg.enabled) {
            reason = "Disabled (set MMAUDIO_ENABLED=true after installing MMAudio in ROCm Python env).";
        } else if (!hasRepo) {
            reason = "MMAUDIO_REPO_DIR is not configured or does not exist.";
        } else if (!hasModelDir) {
            reason = "MMAUDIO_MODEL_DIR is not configured or does not exist (auto-download disabled).";
        } else if (!hasWorker) {
            reason = `Worker script missing: ${WORKER_SCRIPT}`;
        }

        return {
            id: this.id,
            name: this.name,
            supportedTypes: [...this.supportedTypes],
            enabled: cfg.enabled,
            available: cfg.enabled && hasRepo && hasModelDir && hasWorker,
            rocmCompatible: true,
            requiresCpuOffload: false,
            cpuOffloadEnabled: false,
            ...(reason ? { reason } : {}),
            configSummary: {
                variant: cfg.variant,
                steps: cfg.steps,
                cfgStrength: cfg.cfgStrength,
                repoConfigured: hasRepo,
                modelDirConfigured: hasModelDir,
                requireGpu: audioConfig.requireGpu,
                estimatedVramGb: "6-8 GB",
            },
        };
    }

    async generate(request: AudioGenerationRequest): Promise<AudioGenerationResult> {
        const availability = await this.getAvailability();
        if (!availability.available) {
            throw new AppError(
                availability.reason ?? "MMAudio is not available.",
                503,
            );
        }

        const cfg = audioConfig.mmaudio;
        const args = [
            WORKER_SCRIPT,
            "--repo-dir",
            cfg.repoDir,
            "--model-dir",
            cfg.modelDir,
            "--variant",
            cfg.variant,
            "--prompt",
            request.prompt,
            "--duration",
            String(request.durationSeconds),
            "--steps",
            String(cfg.steps),
            "--cfg-strength",
            String(cfg.cfgStrength),
            "--seed",
            String(request.seed ?? 42),
            "--output-path",
            request.outputPath,
        ];

        if (request.negativePrompt) {
            args.push("--negative-prompt", request.negativePrompt);
        }
        if (request.videoPath) {
            args.push("--video-path", request.videoPath);
        }
        if (audioConfig.requireGpu) {
            args.push("--require-gpu");
        }

        console.log(`[MMAudio] Generating ${request.audioType} for shot ${request.shotNumber}...`);

        const result = await runSubprocess({
            command: cfg.pythonBin,
            args,
            timeoutMs: cfg.timeoutMs,
            ...(request.signal ? { signal: request.signal } : {}),
            label: "MMAudio",
        });

        const lastLine = result.stdout
            .trim()
            .split(/\r?\n/)
            .filter(Boolean)
            .at(-1);

        if (!lastLine) {
            throw new AppError("MMAudio worker returned no JSON output.", 500);
        }

        const parsed = JSON.parse(lastLine) as {
            outputPath: string;
            durationMs: number;
            device: string;
            peakVramMb?: number | null;
            variant?: string;
            sampleRate?: number;
        };

        return {
            outputPath: parsed.outputPath,
            durationMs: parsed.durationMs,
            modelName: `mmaudio:${parsed.variant ?? cfg.variant}`,
            modelConfig: {
                variant: parsed.variant ?? cfg.variant,
                steps: cfg.steps,
                cfgStrength: cfg.cfgStrength,
                sampleRate: parsed.sampleRate ?? 44100,
                videoConditioned: Boolean(request.videoPath),
                seed: request.seed ?? 42,
            },
            device: parsed.device,
            peakVramMb: parsed.peakVramMb ?? null,
        };
    }

    async unload(): Promise<void> {
        // MMAudio runs in a short-lived Python subprocess, so ROCm/PyTorch
        // releases 100% of GPU memory as soon as the worker process exits.
    }
}

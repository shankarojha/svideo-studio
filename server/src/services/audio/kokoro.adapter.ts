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
    KokoroVoiceInfo,
} from "./audio.types.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const WORKER_SCRIPT = path.resolve(
    __dirname,
    "../../../scripts/audio/run_kokoro.py",
);

/**
 * Verified Kokoro v1.0 voices (upstream hexgrad/kokoro).
 * Bengali (bn) is NOT natively supported and is intentionally omitted.
 */
export const KOKORO_VOICES: readonly KokoroVoiceInfo[] = [
    // American English
    { id: "af_heart", name: "Heart (US Female)", langCode: "a", language: "en-US", gender: "female" },
    { id: "af_bella", name: "Bella (US Female)", langCode: "a", language: "en-US", gender: "female" },
    { id: "af_nicole", name: "Nicole (US Female)", langCode: "a", language: "en-US", gender: "female" },
    { id: "af_sarah", name: "Sarah (US Female)", langCode: "a", language: "en-US", gender: "female" },
    { id: "af_sky", name: "Sky (US Female)", langCode: "a", language: "en-US", gender: "female" },
    { id: "am_adam", name: "Adam (US Male)", langCode: "a", language: "en-US", gender: "male" },
    { id: "am_michael", name: "Michael (US Male)", langCode: "a", language: "en-US", gender: "male" },
    { id: "am_eric", name: "Eric (US Male)", langCode: "a", language: "en-US", gender: "male" },
    { id: "am_fenrir", name: "Fenrir (US Male)", langCode: "a", language: "en-US", gender: "male" },
    // British English
    { id: "bf_emma", name: "Emma (UK Female)", langCode: "b", language: "en-GB", gender: "female" },
    { id: "bf_isabella", name: "Isabella (UK Female)", langCode: "b", language: "en-GB", gender: "female" },
    { id: "bm_george", name: "George (UK Male)", langCode: "b", language: "en-GB", gender: "male" },
    { id: "bm_lewis", name: "Lewis (UK Male)", langCode: "b", language: "en-GB", gender: "male" },
    // Hindi
    { id: "hf_alpha", name: "Alpha (Hindi Female)", langCode: "h", language: "hi", gender: "female" },
    { id: "hf_beta", name: "Beta (Hindi Female)", langCode: "h", language: "hi", gender: "female" },
    { id: "hm_omega", name: "Omega (Hindi Male)", langCode: "h", language: "hi", gender: "male" },
    { id: "hm_psi", name: "Psi (Hindi Male)", langCode: "h", language: "hi", gender: "male" },
    // Spanish / French / Italian / Portuguese / Japanese / Mandarin
    { id: "ef_dora", name: "Dora (Spanish Female)", langCode: "e", language: "es", gender: "female" },
    { id: "ff_siwis", name: "Siwis (French Female)", langCode: "f", language: "fr", gender: "female" },
    { id: "if_sara", name: "Sara (Italian Female)", langCode: "i", language: "it", gender: "female" },
    { id: "pf_dora", name: "Dora (Portuguese BR Female)", langCode: "p", language: "pt-BR", gender: "female" },
    { id: "jf_alpha", name: "Alpha (Japanese Female)", langCode: "j", language: "ja", gender: "female" },
    { id: "zf_xiaobei", name: "Xiaobei (Mandarin Female)", langCode: "z", language: "zh", gender: "female" },
];

export const KOKORO_SUPPORTED_LANGUAGES = [
    "en-US",
    "en-GB",
    "hi",
    "es",
    "fr",
    "it",
    "pt-BR",
    "ja",
    "zh",
] as const;

export function findKokoroVoice(voiceId: string): KokoroVoiceInfo | undefined {
    return KOKORO_VOICES.find((v) => v.id === voiceId);
}

export class KokoroAdapter implements AudioGenerationAdapter {
    readonly id = "kokoro" as const;
    readonly name = "Kokoro TTS (82M)";
    readonly supportedTypes = ["dialogue"] as const;

    async getAvailability(): Promise<AudioModelAvailability> {
        const cfg = audioConfig.kokoro;
        const hasWorker = fs.existsSync(WORKER_SCRIPT);
        const hasModelDir = cfg.modelDir ? fs.existsSync(cfg.modelDir) : true;

        let reason: string | undefined;
        if (!cfg.enabled) {
            reason = "Disabled (set KOKORO_ENABLED=true after installing kokoro & soundfile in ROCm Python env).";
        } else if (!hasWorker) {
            reason = `Worker script missing: ${WORKER_SCRIPT}`;
        } else if (!hasModelDir) {
            reason = `KOKORO_MODEL_DIR does not exist: ${cfg.modelDir}`;
        }

        return {
            id: this.id,
            name: this.name,
            supportedTypes: [...this.supportedTypes],
            enabled: cfg.enabled,
            available: cfg.enabled && hasWorker && hasModelDir,
            rocmCompatible: true,
            requiresCpuOffload: false,
            cpuOffloadEnabled: false,
            ...(reason ? { reason } : {}),
            configSummary: {
                defaultVoice: cfg.defaultVoice,
                supportedLanguages: [...KOKORO_SUPPORTED_LANGUAGES],
                bengaliSupported: false,
                voiceCount: KOKORO_VOICES.length,
                requireGpu: audioConfig.requireGpu,
                estimatedVramGb: "< 2 GB",
            },
        };
    }

    async generate(request: AudioGenerationRequest): Promise<AudioGenerationResult> {
        const availability = await this.getAvailability();
        if (!availability.available) {
            throw new AppError(
                availability.reason ?? "Kokoro TTS is not available.",
                503,
            );
        }

        const cfg = audioConfig.kokoro;
        const voiceId = request.voice ?? cfg.defaultVoice;
        const voice = findKokoroVoice(voiceId);

        if (!voice) {
            throw new AppError(
                `Unsupported Kokoro voice "${voiceId}". Check GET /api/audio/voices (Bengali is not natively supported).`,
                400,
            );
        }

        const speed = request.speed ?? 1.0;
        const args = [
            WORKER_SCRIPT,
            "--text",
            request.prompt,
            "--voice",
            voice.id,
            "--lang-code",
            voice.langCode,
            "--speed",
            String(speed),
            "--output-path",
            request.outputPath,
        ];

        if (cfg.modelDir) {
            args.push("--model-dir", cfg.modelDir);
        }
        if (audioConfig.requireGpu) {
            args.push("--require-gpu");
        }

        console.log(`[Kokoro] Generating dialogue (${voice.id}, ${speed}x) for shot ${request.shotNumber}...`);

        const result = await runSubprocess({
            command: cfg.pythonBin,
            args,
            timeoutMs: cfg.timeoutMs,
            ...(request.signal ? { signal: request.signal } : {}),
            label: "Kokoro TTS",
        });

        const lastLine = result.stdout
            .trim()
            .split(/\r?\n/)
            .filter(Boolean)
            .at(-1);

        if (!lastLine) {
            throw new AppError("Kokoro worker returned no JSON output.", 500);
        }

        const parsed = JSON.parse(lastLine) as {
            outputPath: string;
            durationMs: number;
            device: string;
            peakVramMb?: number | null;
            sampleRate?: number;
        };

        return {
            outputPath: parsed.outputPath,
            durationMs: parsed.durationMs,
            modelName: "kokoro-82m",
            modelConfig: {
                voice: voice.id,
                language: voice.language,
                langCode: voice.langCode,
                speed,
                sampleRate: parsed.sampleRate ?? 24000,
            },
            device: parsed.device,
            peakVramMb: parsed.peakVramMb ?? null,
        };
    }

    async unload(): Promise<void> {
        // Short-lived Python subprocess releases 100% of GPU memory on exit.
    }
}

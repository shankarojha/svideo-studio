import fs from "node:fs";
import path from "node:path";

import { imageConfig } from "../../config/image.js";
import { wanConfig } from "../../config/wan.js";
import { wan14bConfig } from "../../config/wan14b.js";
import { AppError } from "../../utils/app-error.js";
import { comfyUIClient } from "../comfyui/comfyui.instance.js";
import { VideoGenerationExecutor } from "../comfyui/video-generation.executor.js";
import {
    discoverWan14BCapabilities,
} from "../comfyui/workflows/wan22-14b-i2v.adapter.js";
import {
    discoverWanCapabilities,
    filterWanCompatibleLoras,
    type WanCustomLoraSpec,
} from "../comfyui/workflows/wan22-ti2v-5b.adapter.js";
import { getProjectById } from "../project.service.js";
import { getShotById } from "../shot.service.js";
import { VideoAssetService } from "../video-asset.service.js";
import {
    createVideoGeneration,
    updateVideoGeneration,
} from "../video-generation.service.js";
import { modelLifecycleManager } from "../audio/index.js";
import { runShotAudioPipeline } from "../audio/audio-pipeline.service.js";
import type { AudioTrackType } from "../audio/audio.types.js";
import {
    generateShotFrameImage,
    getShotImageOverview,
} from "../image/image-generation.service.js";

export type VideoModelChoice = "ltxv" | "wan22_ti2v_5b" | "wan22_14b_i2v";

export interface Wan14BGenerationOverrides {
    mode?: "i2v" | "fflf";
    negativePrompt?: string;
    width?: number;
    height?: number;
    frames?: number;
    fps?: number;
    steps?: number;
    cfg?: number;
    samplerName?: string;
    scheduler?: string;
    shift?: number;
}

export interface WanGenerationOverrides {
    mode?: "t2v" | "i2v";
    negativePrompt?: string;
    steps?: number;
    cfg?: number;
    samplerName?: string;
    scheduler?: string;
    shift?: number;
    customLoras?: WanCustomLoraSpec[];
    speedLoraEnabled?: boolean;
}

const videoAssetService = new VideoAssetService(
    comfyUIClient,
    imageConfig.storageRoot,
);
const videoExecutor = new VideoGenerationExecutor(
    comfyUIClient,
    videoAssetService,
);

export async function getVideoSystemStatus() {
    const [wanCaps, wan14bCaps, memory] = await Promise.all([
        discoverWanCapabilities(comfyUIClient),
        discoverWan14BCapabilities(comfyUIClient),
        modelLifecycleManager.captureMemorySnapshot(),
    ]);

    const ltxAvailable =
        wanCaps.comfyuiReachable &&
        wanCaps.installedDiffusionModels !== undefined;

    const compatibleWanLoras = filterWanCompatibleLoras(wanCaps.installedLoras);
    const wanDiffusionReady =
        wanConfig.loaderType === "gguf"
            ? wanCaps.installedGgufModels.includes(wanConfig.ggufModelName) &&
              wanCaps.ggufLoaderAvailable
            : wanCaps.installedDiffusionModels.includes(wanConfig.fp16ModelName) &&
              wanCaps.unetLoaderAvailable;

    const wanReady =
        wanCaps.comfyuiReachable &&
        wanDiffusionReady &&
        wanCaps.wanLatentNodeAvailable &&
        wanCaps.installedTextEncoders.includes(wanConfig.textEncoderName) &&
        wanCaps.installedVaes.includes(wanConfig.vaeName);

    return {
        comfyuiReachable: wanCaps.comfyuiReachable,
        defaultModel: "wan22_ti2v_5b" as VideoModelChoice,
        lifecycle: modelLifecycleManager.getState(),
        memory,
        models: [
            {
                id: "ltxv" as VideoModelChoice,
                label: "LTX-Video 2B Distilled (Default)",
                modes: ["i2v", "fflf"],
                available: ltxAvailable,
                supportsLoras: false,
                estimatedVramGb: "~6.0 GB (with T5 fp8)",
            },
            {
                id: "wan22_ti2v_5b" as VideoModelChoice,
                label: "Wan 2.2 TI2V-5B (Q8 GGUF + LoRA Support)",
                modes: ["t2v", "i2v"],
                available: wanReady,
                supportsLoras: true,
                maxCustomLoras: 3,
                speedLoraSupported: wanCaps.speedLoraSupported,
                speedLoraReason: wanCaps.speedLoraReason,
                missingRequirements: wanCaps.missingRequirements,
                defaults: {
                    width: wanConfig.defaultWidth,
                    height: wanConfig.defaultHeight,
                    frames: wanConfig.defaultFrames,
                    fps: wanConfig.defaultFps,
                    steps: wanConfig.defaultSteps,
                    cfg: wanConfig.defaultCfg,
                    samplerName: wanConfig.defaultSampler,
                    scheduler: wanConfig.defaultScheduler,
                    shift: wanConfig.defaultShift,
                },
            },
            {
                id: "wan22_14b_i2v" as VideoModelChoice,
                label: "Wan 2.2 14B I2V (Experimental — Q4_K_M)",
                modes: ["i2v", "fflf"],
                available:
                    wan14bCaps.comfyuiReachable &&
                    wan14bCaps.missingRequirements.length === 0,
                supportsLoras: false,
                estimatedVramGb: "~10.5 GB expert + UMT5 offload (High RAM/Swap)",
                missingRequirements: wan14bCaps.missingRequirements,
                defaults: {
                    width: wan14bConfig.defaultWidth,
                    height: wan14bConfig.defaultHeight,
                    frames: wan14bConfig.defaultFrames,
                    fps: wan14bConfig.defaultFps,
                    steps: wan14bConfig.defaultSteps,
                    cfg: wan14bConfig.defaultCfg,
                    samplerName: wan14bConfig.defaultSampler,
                    scheduler: wan14bConfig.defaultScheduler,
                    shift: wan14bConfig.defaultShift,
                },
            },
        ],
        installedLorasAll: wanCaps.installedLoras,
        compatibleWanLoras,
    };
}

export interface RunSequentialShotPipelineOptions {
    shotId: string;
    runImages?: boolean;
    runVideo?: boolean;
    videoModel?: VideoModelChoice;
    wanOptions?: WanGenerationOverrides;
    wan14bOptions?: Wan14BGenerationOverrides;
    audioStages?: AudioTrackType[];
    mixAudio?: boolean;
    muxAudioWithVideo?: boolean;
    requireApprovedFrames?: boolean;
    videoSeed?: number;
    promptOverride?: string;
}

/**
 * Executes the strict sequential pipeline for a shot:
 * 1. (Optional) Generate First & Last Frames -> release & verify image model unload.
 * 2. (Optional) Generate Video (LTX-Video [default] or Wan 2.2 TI2V-5B) -> release & verify unload.
 * 3. (Optional) Generate Audio tracks sequentially -> Mix -> Mux (-c:v copy).
 */
export async function runSequentialShotPipeline(
    options: RunSequentialShotPipelineOptions,
) {
    const shot = await getShotById(options.shotId);
    if (!shot) {
        throw new AppError("Shot not found", 404);
    }

    const project = await getProjectById(shot.project_id);
    const overview = await getShotImageOverview(shot.id);
    const shouldRunImages = options.runImages ?? overview.config.generateFrames;

    let firstFrameGenId = overview.config.activeFirstFrameGenerationId;
    let lastFrameGenId = overview.config.activeLastFrameGenerationId;

    // ------------------------------------------------------------------
    // Stage 1: Image Generation (First Frame -> Last Frame -> Unload)
    // ------------------------------------------------------------------
    if (shouldRunImages) {
        try {
            const first = await generateShotFrameImage({
                shotId: shot.id,
                frameType: "first",
                unloadAfter: false,
            });
            firstFrameGenId = first.id;

            const last = await generateShotFrameImage({
                shotId: shot.id,
                frameType: "last",
                unloadAfter: true,
            });
            lastFrameGenId = last.id;
        } finally {
            await modelLifecycleManager.unloadCurrentModel();
        }
    }

    const refreshedShot = (await getShotById(shot.id))!;
    const refreshedOverview = await getShotImageOverview(shot.id);

    // ------------------------------------------------------------------
    // Stage 2: Video Generation (LTX-Video [default] or Wan 2.2 TI2V-5B)
    // ------------------------------------------------------------------
    let videoResult: unknown = null;
    if (options.runVideo !== false) {
        const videoModel: VideoModelChoice = options.videoModel ?? "wan22_ti2v_5b";
        const prompt = (
            options.promptOverride ??
            refreshedShot.video_prompt ??
            ""
        ).trim();

        if (!prompt) {
            throw new AppError(
                "Shot video_prompt (or promptOverride) is required before generating video.",
                400,
            );
        }

        if (imageConfig.requireGpu) {
            await modelLifecycleManager.assertComfyUIGpuReady();
        }

        if (videoModel === "wan22_14b_i2v") {
            const wan14bMode: "i2v" | "fflf" =
                options.wan14bOptions?.mode ??
                (project?.default_video_mode === "fflf" && refreshedShot.last_frame_path
                    ? "fflf"
                    : "i2v");

            if (!refreshedShot.input_image_path) {
                throw new AppError(
                    "Wan 2.2 14B I2V requires a first frame image (input_image_path).",
                    400,
                );
            }

            const firstFrameAbs = path.resolve(
                imageConfig.storageRoot,
                refreshedShot.input_image_path,
            );
            if (!fs.existsSync(firstFrameAbs)) {
                throw new AppError(
                    `First frame file missing on disk: ${refreshedShot.input_image_path}`,
                    404,
                );
            }

            let lastFrameAbs: string | null = null;
            if (wan14bMode === "fflf") {
                if (!refreshedShot.last_frame_path) {
                    throw new AppError(
                        "Wan 2.2 14B FFLF mode requires a last frame image (last_frame_path).",
                        400,
                    );
                }
                lastFrameAbs = path.resolve(
                    imageConfig.storageRoot,
                    refreshedShot.last_frame_path,
                );
                if (!fs.existsSync(lastFrameAbs)) {
                    throw new AppError(
                        `Last frame file missing on disk: ${refreshedShot.last_frame_path}`,
                        404,
                    );
                }
            }

            const caps14b = await discoverWan14BCapabilities(comfyUIClient);
            if (caps14b.missingRequirements.length > 0) {
                throw new AppError(
                    `Wan 2.2 14B I2V is missing required components: ${caps14b.missingRequirements.join("; ")}`,
                    400,
                );
            }

            const width = options.wan14bOptions?.width ?? wan14bConfig.defaultWidth;
            const height = options.wan14bOptions?.height ?? wan14bConfig.defaultHeight;
            const fps = options.wan14bOptions?.fps ?? wan14bConfig.defaultFps;
            const frames = options.wan14bOptions?.frames ?? wan14bConfig.defaultFrames;
            const durationSeconds = Math.max(1, Number(((frames - 1) / fps).toFixed(2)));

            const videoGen = await createVideoGeneration({
                shot_id: refreshedShot.id,
                prompt,
                negative_prompt:
                    options.wan14bOptions?.negativePrompt ??
                    refreshedShot.negative_prompt ??
                    null,
                generation_mode: wan14bMode,
                first_frame_path: refreshedShot.input_image_path,
                target_last_frame_path:
                    wan14bMode === "fflf" ? refreshedShot.last_frame_path : null,
                width,
                height,
                fps,
                duration_seconds: durationSeconds,
                model_name: `wan22_14b_i2v:${wan14bConfig.highNoiseGgufModel}`,
                workflow_path: "wan22-14b-i2v-api.json",
                seed: options.videoSeed ?? null,
                status: "queued",
            });

            try {
                await updateVideoGeneration(videoGen.id, {
                    status: "running",
                    started_at: new Date().toISOString(),
                });

                const startedAt = Date.now();
                const execution = await modelLifecycleManager.runExclusive(
                    "wan22_14b_i2v",
                    videoGen.id,
                    async () => {
                        const uploadedFirst = await comfyUIClient.uploadImage(
                            firstFrameAbs,
                            { type: "input", overwrite: true },
                        );
                        let endImageFilename: string | undefined;
                        if (wan14bMode === "fflf" && lastFrameAbs) {
                            const uploadedLast = await comfyUIClient.uploadImage(
                                lastFrameAbs,
                                { type: "input", overwrite: true },
                            );
                            endImageFilename = uploadedLast.name;
                        }

                        const resolvedNegPrompt =
                            options.wan14bOptions?.negativePrompt ??
                            refreshedShot.negative_prompt ??
                            undefined;

                        return videoExecutor.executeWan2214B(
                            {
                                mode: wan14bMode,
                                prompt,
                                ...(resolvedNegPrompt
                                    ? { negativePrompt: resolvedNegPrompt }
                                    : {}),
                                startImageFilename: uploadedFirst.name,
                                ...(endImageFilename ? { endImageFilename } : {}),
                                width,
                                height,
                                frames,
                                fps,
                                steps: options.wan14bOptions?.steps ?? wan14bConfig.defaultSteps,
                                cfg: options.wan14bOptions?.cfg ?? wan14bConfig.defaultCfg,
                                samplerName:
                                    options.wan14bOptions?.samplerName ??
                                    wan14bConfig.defaultSampler,
                                scheduler:
                                    options.wan14bOptions?.scheduler ??
                                    wan14bConfig.defaultScheduler,
                                shift: options.wan14bOptions?.shift ?? wan14bConfig.defaultShift,
                                ...(options.videoSeed !== undefined
                                    ? { seed: options.videoSeed }
                                    : {}),
                            },
                            { generationId: videoGen.id, shotId: refreshedShot.id },
                        );
                    },
                    { unloadAfter: true },
                );

                await updateVideoGeneration(videoGen.id, {
                    status: "completed",
                    comfyui_job_id: execution.promptId,
                    completed_at: new Date().toISOString(),
                    generation_time_ms: Date.now() - startedAt,
                });

                videoResult = {
                    generationId: videoGen.id,
                    model: "wan22_14b_i2v",
                    mode: wan14bMode,
                    promptId: execution.promptId,
                    outputVideoPath: execution.video.outputVideoPath ?? null,
                };
            } catch (error) {
                await updateVideoGeneration(videoGen.id, {
                    status: "failed",
                    error_message:
                        error instanceof Error ? error.message : String(error),
                    completed_at: new Date().toISOString(),
                });
                throw error;
            }
        } else if (videoModel === "wan22_ti2v_5b") {
            const wanMode: "t2v" | "i2v" =
                options.wanOptions?.mode ??
                (refreshedShot.input_image_path ? "i2v" : "t2v");

            let firstFrameAbs: string | null = null;
            if (wanMode === "i2v") {
                if (!refreshedShot.input_image_path) {
                    throw new AppError(
                        "Wan I2V mode requires a first frame image (input_image_path). Use mode='t2v' for prompt-only generation.",
                        400,
                    );
                }
                firstFrameAbs = path.resolve(
                    imageConfig.storageRoot,
                    refreshedShot.input_image_path,
                );
                if (!fs.existsSync(firstFrameAbs)) {
                    throw new AppError(
                        `First frame file missing on disk: ${refreshedShot.input_image_path}`,
                        404,
                    );
                }
            }

            const width =
                refreshedShot.width ??
                project.default_width ??
                wanConfig.defaultWidth;
            const height =
                refreshedShot.height ??
                project.default_height ??
                wanConfig.defaultHeight;
            const fps =
                refreshedShot.fps ??
                project.default_fps ??
                wanConfig.defaultFps;
            const durationSeconds =
                Number(refreshedShot.duration_seconds) ||
                Number(project.default_duration_seconds) ||
                3;
            const frames = Math.max(5, Math.round(durationSeconds * fps));

            const caps = await discoverWanCapabilities(comfyUIClient);
            if (caps.missingRequirements.length > 0) {
                throw new AppError(
                    `Wan 2.2 TI2V-5B requirements missing: ${caps.missingRequirements.join("; ")}`,
                    503,
                );
            }

            const videoGen = await createVideoGeneration({
                shot_id: refreshedShot.id,
                prompt,
                negative_prompt:
                    options.wanOptions?.negativePrompt ??
                    refreshedShot.negative_prompt,
                generation_mode: "i2v",
                first_frame_path: refreshedShot.input_image_path,
                width,
                height,
                fps,
                duration_seconds: durationSeconds,
                model_name:
                    wanConfig.loaderType === "gguf"
                        ? wanConfig.ggufModelName
                        : wanConfig.fp16ModelName,
                workflow_path: "wan22-ti2v-5b-api.json",
                seed: options.videoSeed ?? null,
                status: "queued",
            });

            try {
                await updateVideoGeneration(videoGen.id, {
                    status: "running",
                    started_at: new Date().toISOString(),
                });

                const startedAt = Date.now();
                const execution = await modelLifecycleManager.runExclusive(
                    "wan22_ti2v_5b",
                    videoGen.id,
                    async () => {
                        let startImageFilename: string | undefined;
                        if (wanMode === "i2v" && firstFrameAbs) {
                            const uploadedFirst = await comfyUIClient.uploadImage(
                                firstFrameAbs,
                                { type: "input", overwrite: true },
                            );
                            startImageFilename = uploadedFirst.name;
                        }

                        const resolvedNegPrompt =
                            options.wanOptions?.negativePrompt ??
                            refreshedShot.negative_prompt ??
                            undefined;

                        return videoExecutor.executeWan22(
                            {
                                mode: wanMode,
                                prompt,
                                ...(resolvedNegPrompt
                                    ? { negativePrompt: resolvedNegPrompt }
                                    : {}),
                                ...(startImageFilename
                                    ? { startImageFilename }
                                    : {}),
                                width,
                                height,
                                frames,
                                fps,
                                steps:
                                    options.wanOptions?.steps ??
                                    wanConfig.defaultSteps,
                                cfg:
                                    options.wanOptions?.cfg ??
                                    wanConfig.defaultCfg,
                                samplerName:
                                    options.wanOptions?.samplerName ??
                                    wanConfig.defaultSampler,
                                scheduler:
                                    options.wanOptions?.scheduler ??
                                    wanConfig.defaultScheduler,
                                shift:
                                    options.wanOptions?.shift ??
                                    wanConfig.defaultShift,
                                ...(options.videoSeed !== undefined
                                    ? { seed: options.videoSeed }
                                    : {}),
                                ...(options.wanOptions?.speedLoraEnabled !== undefined
                                    ? {
                                          speedLora: {
                                              enabled:
                                                  options.wanOptions
                                                      .speedLoraEnabled,
                                          },
                                      }
                                    : {}),
                                ...(options.wanOptions?.customLoras
                                    ? {
                                          customLoras:
                                              options.wanOptions.customLoras,
                                      }
                                    : {}),
                            },
                            { generationId: videoGen.id, shotId: refreshedShot.id },
                            caps.installedLoras,
                        );
                    },
                    { unloadAfter: true },
                );

                await updateVideoGeneration(videoGen.id, {
                    status: "completed",
                    comfyui_job_id: execution.promptId,
                    completed_at: new Date().toISOString(),
                    generation_time_ms: Date.now() - startedAt,
                });

                videoResult = {
                    generationId: videoGen.id,
                    model: "wan22_ti2v_5b",
                    mode: wanMode,
                    promptId: execution.promptId,
                    appliedLoras: execution.appliedLoras,
                    outputVideoPath: execution.video.outputVideoPath ?? null,
                };
            } catch (error) {
                await updateVideoGeneration(videoGen.id, {
                    status: "failed",
                    error_message:
                        error instanceof Error ? error.message : String(error),
                    completed_at: new Date().toISOString(),
                });
                throw error;
            }
        } else {
            // Existing LTX-Video 2B Distilled workflow (FFLF or I2V — unchanged)
            const mode = (refreshedShot.video_mode ??
                project.default_video_mode ??
                "i2v") as "fflf" | "i2v";

            if (options.requireApprovedFrames) {
                const firstGen = refreshedOverview.generations.find(
                    (g) =>
                        g.id ===
                        refreshedOverview.config.activeFirstFrameGenerationId,
                );
                if (firstGen && !firstGen.is_approved) {
                    throw new AppError(
                        "First frame has not been approved by the user yet.",
                        400,
                    );
                }
                if (mode === "fflf") {
                    const lastGen = refreshedOverview.generations.find(
                        (g) =>
                            g.id ===
                            refreshedOverview.config.activeLastFrameGenerationId,
                    );
                    if (lastGen && !lastGen.is_approved) {
                        throw new AppError(
                            "Last frame has not been approved by the user yet.",
                            400,
                        );
                    }
                }
            }

            const firstFrameRel = refreshedShot.input_image_path;
            if (!firstFrameRel) {
                throw new AppError(
                    "Shot has no first frame image (input_image_path). Generate or upload one first.",
                    400,
                );
            }

            const firstFrameAbs = path.resolve(
                imageConfig.storageRoot,
                firstFrameRel,
            );
            if (!fs.existsSync(firstFrameAbs)) {
                throw new AppError(
                    `First frame file missing on disk: ${firstFrameRel}`,
                    404,
                );
            }

            if (mode === "fflf" && !refreshedShot.last_frame_path) {
                throw new AppError(
                    "FFLF mode requires a target last frame image. Refusing to silently fall back to I2V.",
                    400,
                );
            }

            const width = refreshedShot.width ?? project.default_width ?? 512;
            const height = refreshedShot.height ?? project.default_height ?? 672;
            const fps = refreshedShot.fps ?? project.default_fps ?? 24;
            const durationSeconds =
                Number(refreshedShot.duration_seconds) ||
                Number(project.default_duration_seconds) ||
                3;

            const videoGen = await createVideoGeneration({
                shot_id: refreshedShot.id,
                prompt,
                negative_prompt: refreshedShot.negative_prompt,
                generation_mode: mode,
                first_frame_path: firstFrameRel,
                target_last_frame_path: refreshedShot.last_frame_path,
                target_last_frame_generation_id:
                    mode === "fflf" ? lastFrameGenId : null,
                width,
                height,
                fps,
                duration_seconds: durationSeconds,
                model_name: "ltxv-2b-0.9.8-distilled",
                seed: options.videoSeed ?? null,
                status: "queued",
            });

            try {
                await updateVideoGeneration(videoGen.id, {
                    status: "running",
                    started_at: new Date().toISOString(),
                });

                const startedAt = Date.now();
                const execution = await modelLifecycleManager.runExclusive(
                    "ltxv",
                    videoGen.id,
                    async () => {
                        const uploadedFirst = await comfyUIClient.uploadImage(
                            firstFrameAbs,
                            {
                                type: "input",
                                overwrite: true,
                            },
                        );

                        if (mode === "fflf") {
                            const lastAbs = path.resolve(
                                imageConfig.storageRoot,
                                refreshedShot.last_frame_path!,
                            );
                            if (!fs.existsSync(lastAbs)) {
                                throw new AppError(
                                    `Last frame file missing on disk: ${refreshedShot.last_frame_path}`,
                                    404,
                                );
                            }
                            const uploadedLast = await comfyUIClient.uploadImage(
                                lastAbs,
                                {
                                    type: "input",
                                    overwrite: true,
                                },
                            );

                            return videoExecutor.executeFFLF(
                                {
                                    mode: "fflf",
                                    prompt,
                                    firstFrame: {
                                        filename: uploadedFirst.name,
                                        type: "input",
                                    },
                                    targetLastFrame: {
                                        filename: uploadedLast.name,
                                        type: "input",
                                    },
                                    width,
                                    height,
                                    fps,
                                    durationSeconds,
                                    ...(options.videoSeed !== undefined
                                        ? { seed: options.videoSeed }
                                        : {}),
                                },
                                {
                                    generationId: videoGen.id,
                                    shotId: refreshedShot.id,
                                },
                            );
                        }

                        return videoExecutor.executeI2V(
                            {
                                mode: "i2v",
                                prompt,
                                firstFrame: {
                                    filename: uploadedFirst.name,
                                    type: "input",
                                },
                                width,
                                height,
                                fps,
                                durationSeconds,
                                ...(options.videoSeed !== undefined
                                    ? { seed: options.videoSeed }
                                    : {}),
                            },
                            {
                                generationId: videoGen.id,
                                shotId: refreshedShot.id,
                            },
                        );
                    },
                    { unloadAfter: true },
                );

                await updateVideoGeneration(videoGen.id, {
                    status: "completed",
                    comfyui_job_id: execution.promptId,
                    completed_at: new Date().toISOString(),
                    generation_time_ms: Date.now() - startedAt,
                });

                videoResult = {
                    generationId: videoGen.id,
                    model: "ltxv",
                    mode,
                    promptId: execution.promptId,
                    outputVideoPath: execution.video.outputVideoPath ?? null,
                };
            } catch (error) {
                await updateVideoGeneration(videoGen.id, {
                    status: "failed",
                    error_message:
                        error instanceof Error ? error.message : String(error),
                    completed_at: new Date().toISOString(),
                });
                throw error;
            }
        }
    }

    // ------------------------------------------------------------------
    // Stage 3: Sequential Audio Generation -> Mix -> Mux
    // ------------------------------------------------------------------
    let audioResult: unknown = null;
    if (options.audioStages && options.audioStages.length > 0) {
        audioResult = await runShotAudioPipeline({
            shotId: shot.id,
            stages: options.audioStages,
            conditionOnVideo: true,
            mixAfter: options.mixAudio ?? false,
            muxWithVideoAfter: options.muxAudioWithVideo ?? false,
        });
    }

    return {
        shotId: shot.id,
        firstFrameGenerationId: firstFrameGenId,
        lastFrameGenerationId: lastFrameGenId,
        video: videoResult,
        audio: audioResult,
    };
}

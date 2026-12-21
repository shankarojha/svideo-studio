import fs from "node:fs";
import path from "node:path";

import { imageConfig } from "../../config/image.js";
import { AppError } from "../../utils/app-error.js";
import { comfyUIClient } from "../comfyui/comfyui.instance.js";
import { VideoGenerationExecutor } from "../comfyui/video-generation.executor.js";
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

const videoAssetService = new VideoAssetService(
    comfyUIClient,
    imageConfig.storageRoot,
);
const videoExecutor = new VideoGenerationExecutor(
    comfyUIClient,
    videoAssetService,
);

export interface RunSequentialShotPipelineOptions {
    shotId: string;
    runImages?: boolean;
    runVideo?: boolean;
    audioStages?: AudioTrackType[];
    mixAudio?: boolean;
    muxAudioWithVideo?: boolean;
    requireApprovedFrames?: boolean;
    videoSeed?: number;
}

/**
 * Executes the strict sequential pipeline for a shot:
 * 1. (Optional) Generate First & Last Frames -> release & verify image model unload.
 * 2. (Optional) Generate Video (strictly preserving FFLF or I2V mode) -> release & verify LTX unload.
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
                // Keep model resident only between first & last frame, then unload.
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

    // Refresh shot after possible frame generation updates.
    const refreshedShot = (await getShotById(shot.id))!;
    const refreshedOverview = await getShotImageOverview(shot.id);

    // ------------------------------------------------------------------
    // Stage 2: Video Generation (LTX-Video FFLF or I2V -> Unload)
    // ------------------------------------------------------------------
    let videoResult: unknown = null;
    if (options.runVideo !== false) {
        const mode = (refreshedShot.video_mode ??
            project.default_video_mode ??
            "i2v") as "fflf" | "i2v";

        if (options.requireApprovedFrames) {
            const firstGen = refreshedOverview.generations.find(
                (g) => g.id === refreshedOverview.config.activeFirstFrameGenerationId,
            );
            if (firstGen && !firstGen.is_approved) {
                throw new AppError(
                    "First frame has not been approved by the user yet.",
                    400,
                );
            }
            if (mode === "fflf") {
                const lastGen = refreshedOverview.generations.find(
                    (g) => g.id === refreshedOverview.config.activeLastFrameGenerationId,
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

        const firstFrameAbs = path.resolve(imageConfig.storageRoot, firstFrameRel);
        if (!fs.existsSync(firstFrameAbs)) {
            throw new AppError(`First frame file missing on disk: ${firstFrameRel}`, 404);
        }

        if (mode === "fflf" && !refreshedShot.last_frame_path) {
            throw new AppError(
                "FFLF mode requires a target last frame image. Refusing to silently fall back to I2V.",
                400,
            );
        }

        const prompt = (refreshedShot.video_prompt ?? "").trim();
        if (!prompt) {
            throw new AppError("Shot video_prompt is required before generating video.", 400);
        }

        const width = refreshedShot.width ?? project.default_width ?? 512;
        const height = refreshedShot.height ?? project.default_height ?? 672;
        const fps = refreshedShot.fps ?? project.default_fps ?? 24;
        const durationSeconds =
            Number(refreshedShot.duration_seconds) ||
            Number(project.default_duration_seconds) ||
            3;

        if (imageConfig.requireGpu) {
            await modelLifecycleManager.assertComfyUIGpuReady();
        }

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
                    const uploadedFirst = await comfyUIClient.uploadImage(firstFrameAbs, {
                        type: "input",
                        overwrite: true,
                    });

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
                        const uploadedLast = await comfyUIClient.uploadImage(lastAbs, {
                            type: "input",
                            overwrite: true,
                        });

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
                            { generationId: videoGen.id, shotId: refreshedShot.id },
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
                mode,
                promptId: execution.promptId,
                outputVideoPath: execution.video.outputVideoPath ?? null,
            };
        } catch (error) {
            await updateVideoGeneration(videoGen.id, {
                status: "failed",
                error_message: error instanceof Error ? error.message : String(error),
                completed_at: new Date().toISOString(),
            });
            throw error;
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

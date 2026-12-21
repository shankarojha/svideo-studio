import fs from "node:fs";
import path from "node:path";

import { imageConfig, type ImageModelFamily } from "../../config/image.js";
import { supabase } from "../../config/supabase.js";
import type { Database } from "../../types/database.types.js";
import { AppError } from "../../utils/app-error.js";
import { comfyUIClient } from "../comfyui/comfyui.instance.js";
import { modelLifecycleManager } from "../audio/index.js";
import { getShotById, updateShot } from "../shot.service.js";
import { buildContinuityFramePrompts } from "./image-prompt.service.js";
import { ImageStorageService } from "./image-storage.service.js";
import {
    getImageWorkflowAdapter,
    resolveImageOutput,
} from "./image-workflow.adapter.js";
import type {
    FramePromptContextInput,
    FrameType,
    ImageModelStatus,
    ShotImageConfig,
} from "./image.types.js";

export type ImageGenerationRow =
    Database["public"]["Tables"]["image_generations"]["Row"];
type ImageGenerationInsert =
    Database["public"]["Tables"]["image_generations"]["Insert"];
type ImageGenerationUpdate =
    Database["public"]["Tables"]["image_generations"]["Update"];

const imageStorageService = new ImageStorageService(
    comfyUIClient,
    imageConfig.storageRoot,
);

const activeImageControllers = new Map<string, AbortController>();

function extractShotImageConfig(shot: Record<string, unknown>): ShotImageConfig {
    return {
        generateFrames: Boolean(shot.generate_frames ?? false),
        firstFramePrompt: (shot.first_frame_prompt as string | null) ?? null,
        lastFramePrompt: (shot.last_frame_prompt as string | null) ?? null,
        imageNegativePrompt: (shot.image_negative_prompt as string | null) ?? null,
        imageWidth: (shot.image_width as number | null) ?? null,
        imageHeight: (shot.image_height as number | null) ?? null,
        imageSeed: (shot.image_seed as number | null) ?? null,
        imageSteps: (shot.image_steps as number | null) ?? null,
        imageCfgScale: (shot.image_cfg_scale as number | null) ?? null,
        imageModelName: (shot.image_model_name as string | null) ?? null,
        activeFirstFrameGenerationId:
            (shot.active_first_frame_generation_id as string | null) ?? null,
        activeLastFrameGenerationId:
            (shot.active_last_frame_generation_id as string | null) ?? null,
    };
}

async function fetchInstalledCheckpointsFromComfyUI(): Promise<{
    reachable: boolean;
    checkpoints: string[];
}> {
    try {
        const info = await comfyUIClient.getObjectInfo("CheckpointLoaderSimple");
        const ckptNode = info.CheckpointLoaderSimple as
            | { input?: { required?: { ckpt_name?: unknown[] } } }
            | undefined;
        const list = ckptNode?.input?.required?.ckpt_name?.[0];
        return {
            reachable: true,
            checkpoints: Array.isArray(list) ? list.map(String) : [],
        };
    } catch {
        return { reachable: false, checkpoints: [] };
    }
}

export async function getImageSystemStatus() {
    const [{ reachable, checkpoints }, memory] = await Promise.all([
        fetchInstalledCheckpointsFromComfyUI(),
        modelLifecycleManager.captureMemorySnapshot(),
    ]);

    const models: ImageModelStatus[] = imageConfig.models.map((profile) => {
        const installed = checkpoints.includes(profile.configuredCheckpoint);
        return {
            id: profile.id,
            label: profile.label,
            checkpointName: profile.configuredCheckpoint,
            installed,
            supportedByHardware: profile.supportedByHardware,
            requiresCpuOffload: profile.requiresCpuOffload,
            rocmStatus: profile.rocmStatus,
            estimatedVramGb: profile.estimatedVramGb,
            defaultWidth: profile.defaultWidth,
            defaultHeight: profile.defaultHeight,
            defaultSteps: profile.defaultSteps,
            defaultCfgScale: profile.defaultCfgScale,
            notes: profile.notes,
        };
    });

    return {
        comfyuiReachable: reachable,
        installedCheckpoints: checkpoints,
        requireGpu: imageConfig.requireGpu,
        defaultModelId: imageConfig.defaultModelId,
        lifecycle: modelLifecycleManager.getState(),
        memory,
        models,
    };
}

export async function getShotImageOverview(shotId: string) {
    const shot = await getShotById(shotId);
    if (!shot) {
        throw new AppError("Shot not found", 404);
    }

    const { data: generations, error } = await supabase
        .from("image_generations")
        .select("*")
        .eq("shot_id", shotId)
        .order("created_at", { ascending: false });

    if (error) {
        throw new AppError(`Failed to fetch image generations: ${error.message}`, 500);
    }

    const { data: refLinks } = await supabase
        .from("shot_reference_assets")
        .select("reference_asset_id, reference_assets(id, name, asset_type, file_path)")
        .eq("shot_id", shotId);

    return {
        shotId: shot.id,
        projectId: shot.project_id,
        shotNumber: shot.shot_number,
        videoMode: shot.video_mode,
        inputImagePath: shot.input_image_path,
        lastFramePath: shot.last_frame_path,
        config: extractShotImageConfig(shot as unknown as Record<string, unknown>),
        generations: generations ?? [],
        referenceAssets: refLinks ?? [],
    };
}

export async function updateShotImageConfig(
    shotId: string,
    patch: Partial<ShotImageConfig>,
): Promise<ShotImageConfig> {
    const updatePayload: Record<string, unknown> = {};

    if (patch.generateFrames !== undefined) updatePayload.generate_frames = patch.generateFrames;
    if (patch.firstFramePrompt !== undefined) updatePayload.first_frame_prompt = patch.firstFramePrompt;
    if (patch.lastFramePrompt !== undefined) updatePayload.last_frame_prompt = patch.lastFramePrompt;
    if (patch.imageNegativePrompt !== undefined) updatePayload.image_negative_prompt = patch.imageNegativePrompt;
    if (patch.imageWidth !== undefined) updatePayload.image_width = patch.imageWidth;
    if (patch.imageHeight !== undefined) updatePayload.image_height = patch.imageHeight;
    if (patch.imageSeed !== undefined) updatePayload.image_seed = patch.imageSeed;
    if (patch.imageSteps !== undefined) updatePayload.image_steps = patch.imageSteps;
    if (patch.imageCfgScale !== undefined) updatePayload.image_cfg_scale = patch.imageCfgScale;
    if (patch.imageModelName !== undefined) updatePayload.image_model_name = patch.imageModelName;

    const updated = await updateShot(shotId, updatePayload);
    return extractShotImageConfig(updated as unknown as Record<string, unknown>);
}

export async function deriveAndSaveShotFramePrompts(
    shotId: string,
    context: FramePromptContextInput,
    saveToShot = true,
) {
    const shot = await getShotById(shotId);
    if (!shot) {
        throw new AppError("Shot not found", 404);
    }

    const derived = buildContinuityFramePrompts(context);

    if (saveToShot) {
        await updateShot(shotId, {
            first_frame_prompt: derived.firstFramePrompt,
            last_frame_prompt: derived.lastFramePrompt,
            image_negative_prompt: derived.negativePrompt,
        });
    }

    return derived;
}

async function insertImageGeneration(
    payload: ImageGenerationInsert,
): Promise<ImageGenerationRow> {
    const { data, error } = await supabase
        .from("image_generations")
        .insert(payload)
        .select()
        .single();

    if (error) {
        throw new AppError(`Failed to create image generation: ${error.message}`, 500);
    }
    return data;
}

async function patchImageGeneration(
    generationId: string,
    payload: ImageGenerationUpdate,
): Promise<ImageGenerationRow> {
    const { data, error } = await supabase
        .from("image_generations")
        .update(payload)
        .eq("id", generationId)
        .select()
        .single();

    if (error) {
        throw new AppError(`Failed to update image generation: ${error.message}`, 500);
    }
    return data;
}

export function cancelImageGeneration(generationId: string): boolean {
    const controller = activeImageControllers.get(generationId);
    if (!controller) return false;
    controller.abort();
    return true;
}

function resolveModelProfile(requestedModelId?: string | null) {
    const modelId = (requestedModelId || imageConfig.defaultModelId) as ImageModelFamily;
    const profile = imageConfig.models.find((m) => m.id === modelId);
    if (!profile) {
        throw new AppError(`Unknown image model "${modelId}".`, 400);
    }
    if (!profile.supportedByHardware) {
        throw new AppError(
            `Image model "${profile.label}" is disabled for this 16 GB VRAM/RAM hardware (${profile.notes})`,
            400,
        );
    }
    return profile;
}

export async function generateShotFrameImage(options: {
    shotId: string;
    frameType: FrameType;
    modelId?: ImageModelFamily;
    checkpointOverride?: string;
    promptOverride?: string;
    negativePromptOverride?: string;
    width?: number;
    height?: number;
    seed?: number;
    steps?: number;
    cfgScale?: number;
    referenceImagePath?: string | null;
    denoiseStrength?: number;
    unloadAfter?: boolean;
}): Promise<ImageGenerationRow> {
    const shot = await getShotById(options.shotId);
    if (!shot) {
        throw new AppError("Shot not found", 404);
    }

    const config = extractShotImageConfig(shot as unknown as Record<string, unknown>);
    const profile = resolveModelProfile(options.modelId ?? config.imageModelName);
    const checkpointName = options.checkpointOverride ?? profile.configuredCheckpoint;

    const prompt = (
        options.promptOverride ??
        (options.frameType === "first" ? config.firstFramePrompt : config.lastFramePrompt) ??
        ""
    ).trim();

    if (!prompt) {
        throw new AppError(
            `No positive prompt provided for ${options.frameType} frame generation.`,
            400,
        );
    }

    const negativePrompt = (
        options.negativePromptOverride ??
        config.imageNegativePrompt ??
        "blurry, low quality, deformed, watermark"
    ).trim();

    const width = options.width ?? config.imageWidth ?? shot.width ?? profile.defaultWidth;
    const height = options.height ?? config.imageHeight ?? shot.height ?? profile.defaultHeight;
    const steps = options.steps ?? config.imageSteps ?? profile.defaultSteps;
    const cfgScale = options.cfgScale ?? config.imageCfgScale ?? profile.defaultCfgScale;
    const seed =
        options.seed ??
        config.imageSeed ??
        Math.floor(Math.random() * 2_000_000_000) + 1;

    // Resolve conditioning reference image (for last frame, default to active first frame if available).
    let localReferencePath: string | null = null;
    if (options.referenceImagePath) {
        localReferencePath = path.resolve(imageConfig.storageRoot, options.referenceImagePath);
    } else if (options.frameType === "last" && shot.input_image_path) {
        const candidate = path.resolve(imageConfig.storageRoot, shot.input_image_path);
        if (fs.existsSync(candidate)) {
            localReferencePath = candidate;
        }
    }

    const adapter = getImageWorkflowAdapter(profile.id);
    const row = await insertImageGeneration({
        project_id: shot.project_id,
        shot_id: shot.id,
        frame_type: options.frameType,
        model_name: `${profile.id}:${checkpointName}`,
        prompt,
        negative_prompt: negativePrompt,
        input_image_path: localReferencePath
            ? path.relative(imageConfig.storageRoot, localReferencePath)
            : null,
        width,
        height,
        seed,
        steps,
        cfg_scale: cfgScale,
        status: "queued",
        is_approved: false,
        is_active: false,
    });

    const controller = new AbortController();
    activeImageControllers.set(row.id, controller);
    const startedAtMs = Date.now();

    try {
        await patchImageGeneration(row.id, {
            status: "running",
            started_at: new Date().toISOString(),
        });

        // Strict GPU check & model check before queuing.
        if (imageConfig.requireGpu) {
            await modelLifecycleManager.assertComfyUIGpuReady();
        }
        const { checkpoints } = await fetchInstalledCheckpointsFromComfyUI();
        if (!checkpoints.includes(checkpointName)) {
            throw new AppError(
                `Checkpoint "${checkpointName}" is not installed in ComfyUI. Available checkpoints: [${checkpoints.join(", ") || "none"}]. Automatic model downloads are disabled.`,
                400,
            );
        }

        const saved = await modelLifecycleManager.runExclusive(
            profile.id,
            row.id,
            async () => {
                let uploadedRefFilename: string | null = null;
                if (localReferencePath && fs.existsSync(localReferencePath)) {
                    const uploaded = await comfyUIClient.uploadImage(localReferencePath, {
                        type: "input",
                        overwrite: true,
                    });
                    uploadedRefFilename = uploaded.name;
                }

                const prepared = adapter.prepare({
                    modelId: profile.id,
                    checkpointName,
                    positivePrompt: prompt,
                    negativePrompt,
                    width,
                    height,
                    seed,
                    steps,
                    cfgScale,
                    referenceImageFilename: uploadedRefFilename,
                    ...(options.denoiseStrength !== undefined
                        ? { denoiseStrength: options.denoiseStrength }
                        : {}),
                });

                const queued = await comfyUIClient.queuePrompt(prepared.request);
                await patchImageGeneration(row.id, {
                    comfyui_job_id: queued.prompt_id,
                    workflow_path: prepared.workflowFile,
                });

                const history = await comfyUIClient.waitForCompletion(queued.prompt_id, {
                    signal: controller.signal,
                });
                const outputImg = resolveImageOutput(history, queued.prompt_id);

                return imageStorageService.saveFromComfyUI({
                    projectId: shot.project_id,
                    shotNumber: shot.shot_number,
                    generationId: row.id,
                    frameType: options.frameType,
                    output: outputImg,
                });
            },
            { unloadAfter: options.unloadAfter ?? true },
        );

        const completed = await patchImageGeneration(row.id, {
            status: "completed",
            output_image_path: saved.relativePath,
            generation_time_ms: Date.now() - startedAtMs,
            completed_at: new Date().toISOString(),
            // Never auto-approve generated images; user retains explicit control.
            is_approved: false,
        });

        // Set as active candidate while preserving all prior history rows.
        return await setActiveFrameGeneration({
            shotId: shot.id,
            generationId: completed.id,
            approve: false,
        });
    } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        const isCancelled = controller.signal.aborted;
        await patchImageGeneration(row.id, {
            status: isCancelled ? "cancelled" : "failed",
            error_message: message,
            completed_at: new Date().toISOString(),
        });
        throw error;
    } finally {
        activeImageControllers.delete(row.id);
    }
}

export async function uploadReplacementFrameImage(options: {
    shotId: string;
    frameType: FrameType;
    imageBase64: string;
    filename?: string;
    approve?: boolean;
}): Promise<ImageGenerationRow> {
    const shot = await getShotById(options.shotId);
    if (!shot) {
        throw new AppError("Shot not found", 404);
    }

    const row = await insertImageGeneration({
        project_id: shot.project_id,
        shot_id: shot.id,
        frame_type: options.frameType,
        model_name: "manual_upload",
        prompt: options.filename ? `Manual upload: ${options.filename}` : "Manual upload",
        status: "running",
        is_approved: false,
        is_active: false,
    });

    try {
        const saved = await imageStorageService.saveFromBase64({
            projectId: shot.project_id,
            shotNumber: shot.shot_number,
            generationId: row.id,
            frameType: options.frameType,
            dataUrlOrBase64: options.imageBase64,
        });

        await patchImageGeneration(row.id, {
            status: "completed",
            output_image_path: saved.relativePath,
            completed_at: new Date().toISOString(),
        });

        return await setActiveFrameGeneration({
            shotId: shot.id,
            generationId: row.id,
            approve: options.approve ?? true,
        });
    } catch (error) {
        await patchImageGeneration(row.id, {
            status: "failed",
            error_message: error instanceof Error ? error.message : String(error),
            completed_at: new Date().toISOString(),
        });
        throw error;
    }
}

export async function setActiveFrameGeneration(options: {
    shotId: string;
    generationId: string;
    approve?: boolean;
}): Promise<ImageGenerationRow> {
    const { data: gen, error } = await supabase
        .from("image_generations")
        .select("*")
        .eq("id", options.generationId)
        .eq("shot_id", options.shotId)
        .maybeSingle();

    if (error) {
        throw new AppError(`Failed to load image generation: ${error.message}`, 500);
    }
    if (!gen) {
        throw new AppError("Image generation not found for this shot", 404);
    }
    if (gen.status !== "completed" || !gen.output_image_path) {
        throw new AppError("Only completed image generations can be activated.", 400);
    }

    const frameType = gen.frame_type as FrameType;

    // Deactivate previous active rows for this frame_type without deleting history.
    await supabase
        .from("image_generations")
        .update({ is_active: false })
        .eq("shot_id", options.shotId)
        .eq("frame_type", frameType);

    const updatedGen = await patchImageGeneration(gen.id, {
        is_active: true,
        ...(options.approve !== undefined ? { is_approved: options.approve } : {}),
    });

    if (frameType === "first") {
        await updateShot(options.shotId, {
            input_image_path: gen.output_image_path,
            active_first_frame_generation_id: gen.id,
        });
    } else {
        await updateShot(options.shotId, {
            last_frame_path: gen.output_image_path,
            active_last_frame_generation_id: gen.id,
        });
    }

    return updatedGen;
}

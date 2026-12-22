import fs from "node:fs";
import path from "node:path";
import type { Request, Response } from "express";

import { imageConfig, type ImageModelFamily } from "../config/image.js";
import { asyncHandler } from "../utils/async-handler.js";
import { AppError } from "../utils/app-error.js";
import type { AudioTrackType } from "../services/audio/audio.types.js";
import {
    runSequentialShotPipeline,
    type VideoModelChoice,
    type WanGenerationOverrides,
} from "../services/generation/sequential-pipeline.service.js";
import {
    cancelImageGeneration,
    deriveAndSaveShotFramePrompts,
    generateShotFrameImage,
    getImageSystemStatus,
    getShotImageOverview,
    setActiveFrameGeneration,
    updateShotImageConfig,
    uploadReplacementFrameImage,
} from "../services/image/image-generation.service.js";
import type {
    FramePromptContextInput,
    FrameType,
    ShotImageConfig,
} from "../services/image/image.types.js";

export const getImageStatusController = asyncHandler(
    async (_req: Request, res: Response) => {
        const status = await getImageSystemStatus();
        res.status(200).json({ status: "success", data: status });
    },
);

export const getShotImageOverviewController = asyncHandler(
    async (req: Request<{ shotId: string }>, res: Response) => {
        const overview = await getShotImageOverview(req.params.shotId);
        res.status(200).json({ status: "success", data: overview });
    },
);

export const updateShotImageConfigController = asyncHandler(
    async (
        req: Request<{ shotId: string }, unknown, Partial<ShotImageConfig>>,
        res: Response,
    ) => {
        const config = await updateShotImageConfig(req.params.shotId, req.body);
        res.status(200).json({ status: "success", data: config });
    },
);

export const deriveFramePromptsController = asyncHandler(
    async (
        req: Request<
            { shotId: string },
            unknown,
            FramePromptContextInput & { saveToShot?: boolean }
        >,
        res: Response,
    ) => {
        const { saveToShot, ...ctx } = req.body;
        const prompts = await deriveAndSaveShotFramePrompts(
            req.params.shotId,
            ctx,
            saveToShot ?? true,
        );
        res.status(200).json({ status: "success", data: prompts });
    },
);

export const generateFrameImageController = asyncHandler(
    async (
        req: Request<
            { shotId: string },
            unknown,
            {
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
            }
        >,
        res: Response,
    ) => {
        const generation = await generateShotFrameImage({
            shotId: req.params.shotId,
            ...req.body,
        });
        res.status(201).json({ status: "success", data: generation });
    },
);

export const uploadReplacementFrameController = asyncHandler(
    async (
        req: Request<
            { shotId: string },
            unknown,
            {
                frameType: FrameType;
                imageBase64: string;
                filename?: string;
                approve?: boolean;
            }
        >,
        res: Response,
    ) => {
        const generation = await uploadReplacementFrameImage({
            shotId: req.params.shotId,
            ...req.body,
        });
        res.status(201).json({ status: "success", data: generation });
    },
);

export const activateFrameGenerationController = asyncHandler(
    async (
        req: Request<
            { shotId: string },
            unknown,
            { generationId: string; approve?: boolean }
        >,
        res: Response,
    ) => {
        const generation = await setActiveFrameGeneration({
            shotId: req.params.shotId,
            ...req.body,
        });
        res.status(200).json({ status: "success", data: generation });
    },
);

export const cancelImageGenerationController = asyncHandler(
    async (req: Request<{ generationId: string }>, res: Response) => {
        const cancelled = cancelImageGeneration(req.params.generationId);
        res.status(cancelled ? 200 : 404).json({
            status: cancelled ? "success" : "error",
            message: cancelled
                ? "Cancellation requested"
                : "No active image generation found for this ID",
        });
    },
);

export const runSequentialPipelineController = asyncHandler(
    async (
        req: Request<
            { shotId: string },
            unknown,
            {
                runImages?: boolean;
                runVideo?: boolean;
                videoModel?: VideoModelChoice;
                wanOptions?: WanGenerationOverrides;
                audioStages?: AudioTrackType[];
                mixAudio?: boolean;
                muxAudioWithVideo?: boolean;
                requireApprovedFrames?: boolean;
                videoSeed?: number;
            }
        >,
        res: Response,
    ) => {
        const result = await runSequentialShotPipeline({
            shotId: req.params.shotId,
            ...req.body,
        });
        res.status(200).json({ status: "success", data: result });
    },
);

export const serveImageMediaController = asyncHandler(
    async (req: Request, res: Response) => {
        const relPath = String(req.query.path ?? "").trim();
        if (!relPath) {
            throw new AppError("Missing query parameter 'path'", 400);
        }

        const storageRoot = path.resolve(imageConfig.storageRoot);
        const resolved = path.resolve(storageRoot, relPath);

        if (!resolved.startsWith(storageRoot + path.sep)) {
            throw new AppError("Invalid media path", 403);
        }

        if (!fs.existsSync(resolved)) {
            throw new AppError("Image file not found", 404);
        }

        res.sendFile(resolved);
    },
);

import fs from "node:fs";
import path from "node:path";
import type { Request, Response } from "express";

import { audioConfig } from "../config/audio.js";
import { asyncHandler } from "../utils/async-handler.js";
import { AppError } from "../utils/app-error.js";
import {
    KOKORO_SUPPORTED_LANGUAGES,
    KOKORO_VOICES,
} from "../services/audio/index.js";
import {
    cancelAudioGeneration,
    generateShotSubtitles,
    generateSingleAudioTrack,
    getAudioSystemStatus,
    getShotAudioOverview,
    mixShotAudio,
    muxShotAudioWithVideo,
    updateShotAudioConfig,
} from "../services/audio/audio-generation.service.js";
import { runShotAudioPipeline } from "../services/audio/audio-pipeline.service.js";
import type { AudioTrackType, ShotAudioConfig } from "../services/audio/audio.types.js";

export const getAudioStatusController = asyncHandler(
    async (_req: Request, res: Response) => {
        const status = await getAudioSystemStatus();
        res.status(200).json({ status: "success", data: status });
    },
);

export const getAudioVoicesController = asyncHandler(
    async (_req: Request, res: Response) => {
        res.status(200).json({
            status: "success",
            data: {
                voices: KOKORO_VOICES,
                supportedLanguages: KOKORO_SUPPORTED_LANGUAGES,
                bengaliSupported: false,
            },
        });
    },
);

export const getShotAudioOverviewController = asyncHandler(
    async (req: Request<{ shotId: string }>, res: Response) => {
        const overview = await getShotAudioOverview(req.params.shotId);
        res.status(200).json({ status: "success", data: overview });
    },
);

export const updateShotAudioConfigController = asyncHandler(
    async (
        req: Request<{ shotId: string }, unknown, Partial<ShotAudioConfig>>,
        res: Response,
    ) => {
        const config = await updateShotAudioConfig(req.params.shotId, req.body);
        res.status(200).json({ status: "success", data: config });
    },
);

export const generateAudioController = asyncHandler(
    async (
        req: Request<
            { shotId: string },
            unknown,
            {
                audioType: AudioTrackType;
                promptOverride?: string;
                voiceOverride?: string;
                speedOverride?: number;
                seed?: number;
                conditionOnVideo?: boolean;
            }
        >,
        res: Response,
    ) => {
        const generation = await generateSingleAudioTrack({
            shotId: req.params.shotId,
            ...req.body,
        });
        res.status(201).json({ status: "success", data: generation });
    },
);

export const runAudioPipelineController = asyncHandler(
    async (
        req: Request<
            { shotId: string },
            unknown,
            {
                stages: AudioTrackType[];
                conditionOnVideo?: boolean;
                mixAfter?: boolean;
                muxWithVideoAfter?: boolean;
            }
        >,
        res: Response,
    ) => {
        const result = await runShotAudioPipeline({
            shotId: req.params.shotId,
            ...req.body,
        });
        res.status(200).json({ status: "success", data: result });
    },
);

export const cancelAudioGenerationController = asyncHandler(
    async (req: Request<{ generationId: string }>, res: Response) => {
        const cancelled = cancelAudioGeneration(req.params.generationId);
        res.status(cancelled ? 200 : 404).json({
            status: cancelled ? "success" : "error",
            message: cancelled
                ? "Cancellation requested"
                : "No active audio generation found for this ID",
        });
    },
);

export const mixShotAudioController = asyncHandler(
    async (
        req: Request<
            { shotId: string },
            unknown,
            {
                normalize?: boolean;
                trackOverrides?: Array<{
                    generationId?: string;
                    audioType: AudioTrackType;
                    volume?: number;
                    offsetMs?: number;
                    fadeInMs?: number;
                    fadeOutMs?: number;
                }>;
            }
        >,
        res: Response,
    ) => {
        const result = await mixShotAudio({
            shotId: req.params.shotId,
            ...req.body,
        });
        res.status(200).json({ status: "success", data: result });
    },
);

export const generateShotSubtitlesController = asyncHandler(
    async (
        req: Request<
            { shotId: string },
            unknown,
            { text?: string; durationMs?: number; offsetMs?: number }
        >,
        res: Response,
    ) => {
        const result = await generateShotSubtitles({
            shotId: req.params.shotId,
            ...req.body,
        });
        res.status(200).json({ status: "success", data: result });
    },
);

export const muxShotAudioController = asyncHandler(
    async (
        req: Request<
            { shotId: string },
            unknown,
            {
                videoPath?: string;
                audioPath?: string;
                subtitlePath?: string;
                subtitleMode?: "none" | "soft" | "burn";
                subtitleLanguage?: string;
                autoGenerateSubtitles?: boolean;
            }
        >,
        res: Response,
    ) => {
        const result = await muxShotAudioWithVideo({
            shotId: req.params.shotId,
            ...req.body,
        });
        res.status(200).json({ status: "success", data: result });
    },
);

export const serveAudioMediaController = asyncHandler(
    async (req: Request, res: Response) => {
        const relPath = String(req.query.path ?? "").trim();
        if (!relPath) {
            throw new AppError("Missing query parameter 'path'", 400);
        }

        const storageRoot = path.resolve(audioConfig.storageRoot);
        const resolved = path.resolve(storageRoot, relPath);

        if (!resolved.startsWith(storageRoot + path.sep)) {
            throw new AppError("Invalid media path", 403);
        }

        if (!fs.existsSync(resolved)) {
            throw new AppError("Media file not found", 404);
        }

        res.sendFile(resolved);
    },
);

import fs from 'node:fs';
import path from 'node:path';
import type { Request, Response } from 'express';

import { imageConfig } from '../config/image.js';
import {
    getVideoSystemStatus,
    runSequentialShotPipeline,
    type VideoModelChoice,
    type Wan14BGenerationOverrides,
    type WanGenerationOverrides,
} from '../services/generation/sequential-pipeline.service.js';
import {
    createVideoGeneration,
    getVideoGenerationById,
    getVideoGenerationsByShotId,
    updateVideoGeneration,
} from '../services/video-generation.service.js';

import type {
    VideoGenerationInsert,
    VideoGenerationUpdate,
} from '../types/video.types.js';

import { AppError } from '../utils/app-error.js';
import { asyncHandler } from '../utils/async-handler.js';


export const createVideoGenerationController = asyncHandler(
    async (
        req: Request<Record<string, string>, unknown, VideoGenerationInsert>,
        res: Response,
    ) => {
        const generation =
            await createVideoGeneration(
                req.body,
            );

        res.status(201).json({
            status: 'success',
            data: generation,
        });
    },
);


export const getVideoGenerationsByShotController =
    asyncHandler(
        async (
            req: Request<{ shotId: string }>,
            res: Response,
        ) => {
            const generations =
                await getVideoGenerationsByShotId(
                    req.params.shotId,
                );

            res.status(200).json({
                status: 'success',
                data: generations,
            });
        },
    );


export const getVideoGenerationByIdController =
    asyncHandler(
        async (
            req: Request<{ generationId: string }>,
            res: Response,
        ) => {
            const generation =
                await getVideoGenerationById(
                    req.params.generationId,
                );

            if (!generation) {
                res.status(404).json({
                    status: 'error',
                    message: 'Video generation not found',
                    errors: 'No video generation found with this id',
                });

                return;
            }

            res.status(200).json({
                status: 'success',
                data: generation,
            });
        },
    );


export const updateVideoGenerationController =
    asyncHandler(
        async (
            req: Request<{ generationId: string }, unknown, VideoGenerationUpdate>,
            res: Response,
        ) => {
            const generation =
                await updateVideoGeneration(
                    req.params.generationId,
                    req.body,
                );

            res.status(200).json({
                status: 'success',
                data: generation,
            });
        },
    );


export const getVideoStatusController = asyncHandler(
    async (_req: Request, res: Response) => {
        const status = await getVideoSystemStatus();
        res.status(200).json({
            status: 'success',
            data: status,
        });
    },
);


export const generateShotVideoController = asyncHandler(
    async (
        req: Request<
            { shotId: string },
            unknown,
            {
                videoModel?: VideoModelChoice;
                promptOverride?: string;
                videoSeed?: number;
                wanOptions?: WanGenerationOverrides;
                wan14bOptions?: Wan14BGenerationOverrides;
            }
        >,
        res: Response,
    ) => {
        const result = await runSequentialShotPipeline({
            shotId: req.params.shotId,
            runImages: false,
            runVideo: true,
            ...req.body,
        });

        res.status(200).json({
            status: 'success',
            data: result,
        });
    },
);


export const serveVideoMediaController = asyncHandler(
    async (req: Request, res: Response) => {
        const relPath = String(req.query.path ?? '').trim();
        if (!relPath) {
            throw new AppError("Missing query parameter 'path'", 400);
        }

        const storageRoot = path.resolve(imageConfig.storageRoot);
        const resolved = path.resolve(storageRoot, relPath);

        if (!resolved.startsWith(storageRoot + path.sep)) {
            throw new AppError('Invalid media path', 403);
        }

        if (!fs.existsSync(resolved)) {
            throw new AppError('Video file not found', 404);
        }

        res.sendFile(resolved);
    },
);

import {
    videoWorkflowRegistry,
    Wan2214BI2VAdapter,
    Wan22TI2V5BAdapter,
    type Wan2214BI2VInput,
    type Wan22TI2V5BInput,
} from "./workflows/index.js";

import type {
    FFLFWorkflowInput,
    I2VWorkflowInput,
} from "./workflows/workflow.types.js";

import type {
    ComfyUIHistory,
} from "./comfyui.types.js";

import type {
    ComfyUIClient,
} from "./comfyui.client.js";

import {
    resolveVideoOutput,
} from "./comfyui.output.js";

import type {
    ResolvedComfyUIVideo,
} from "./comfyui.output.js";

import { getShotById } from "../shot.service.js";
import {
    updateVideoGeneration,
} from "../video-generation.service.js";

import {
    VideoAssetService,
} from "../video-asset.service.js";

export interface VideoGenerationExecutionContext {
    generationId: string;
    shotId: string;
}

export class VideoGenerationExecutor {
    constructor(
        private readonly client: ComfyUIClient,
        private readonly videoAssetService: VideoAssetService,
    ) { }

    async submitFFLF(
        input: FFLFWorkflowInput,
    ): Promise<{
        promptId: string;
        mode: "fflf";
    }> {
        const adapter =
            videoWorkflowRegistry.get("fflf");

        const prepared =
            adapter.prepare(input);

        const result =
            await this.client.queuePrompt(
                prepared.request,
            );

        return {
            promptId: result.prompt_id,
            mode: "fflf",
        };
    }

    async submitI2V(
        input: I2VWorkflowInput,
    ): Promise<{
        promptId: string;
        mode: "i2v";
    }> {
        const adapter =
            videoWorkflowRegistry.get("i2v");

        const prepared =
            adapter.prepare(input);

        const result =
            await this.client.queuePrompt(
                prepared.request,
            );

        return {
            promptId: result.prompt_id,
            mode: "i2v",
        };
    }

    async executeFFLF(
        input: FFLFWorkflowInput,
        context: VideoGenerationExecutionContext,
    ): Promise<{
        promptId: string;
        mode: "fflf";
        history: ComfyUIHistory;
        video: ResolvedComfyUIVideo;
    }> {
        const submission =
            await this.submitFFLF(input);

        try {
            const history =
                await this.client.waitForCompletion(
                    submission.promptId,
                );

            const video =
                resolveVideoOutput(
                    history,
                    submission.promptId,
                );

            const shot =
                await getShotById(context.shotId);

            if (!shot) {
                throw new Error(
                    `Shot ${context.shotId} was not found.`,
                );
            }

            const savedVideo =
                await this.videoAssetService.saveComfyUIVideo({
                    projectId: shot.project_id,
                    shotNumber: shot.shot_number,
                    generationId: context.generationId,
                    output: video,
                });

            await updateVideoGeneration(
                context.generationId,
                {
                    output_video_path:
                        savedVideo.relativePath,
                },
            );

            return {
                ...submission,
                history,
                video: {
                    ...video,
                    outputVideoPath:
                        savedVideo.relativePath,
                },
            };
        } finally {
            await this.cleanupMemory();
        }
    }

    async executeI2V(
        input: I2VWorkflowInput,
        context: VideoGenerationExecutionContext,
    ): Promise<{
        promptId: string;
        mode: "i2v";
        history: ComfyUIHistory;
        video: ResolvedComfyUIVideo;
    }> {
        const submission =
            await this.submitI2V(input);

        try {
            const history =
                await this.client.waitForCompletion(
                    submission.promptId,
                );

            const video =
                resolveVideoOutput(
                    history,
                    submission.promptId,
                );

            const shot =
                await getShotById(context.shotId);

            if (!shot) {
                throw new Error(
                    `Shot ${context.shotId} was not found.`,
                );
            }

            const savedVideo =
                await this.videoAssetService.saveComfyUIVideo({
                    projectId: shot.project_id,
                    shotNumber: shot.shot_number,
                    generationId: context.generationId,
                    output: video,
                });

            await updateVideoGeneration(
                context.generationId,
                {
                    output_video_path:
                        savedVideo.relativePath,
                },
            );

            return {
                ...submission,
                history,
                video: {
                    ...video,
                    outputVideoPath:
                        savedVideo.relativePath
                }
            };
        } finally {
            await this.cleanupMemory();
        }
    }

    async submitWan22(
        input: Wan22TI2V5BInput,
        availableLoras?: string[],
    ): Promise<{
        promptId: string;
        mode: "t2v" | "i2v";
        appliedLoras: Array<{ nodeId: string; loraName: string; strength: number }>;
    }> {
        const adapter = new Wan22TI2V5BAdapter();
        const prepared = adapter.prepare(input, availableLoras);
        const result = await this.client.queuePrompt(prepared.request);

        return {
            promptId: result.prompt_id,
            mode: input.mode,
            appliedLoras: prepared.appliedLoras,
        };
    }

    async executeWan22(
        input: Wan22TI2V5BInput,
        context: VideoGenerationExecutionContext,
        availableLoras?: string[],
    ): Promise<{
        promptId: string;
        mode: "t2v" | "i2v";
        appliedLoras: Array<{ nodeId: string; loraName: string; strength: number }>;
        history: ComfyUIHistory;
        video: ResolvedComfyUIVideo;
    }> {
        const submission = await this.submitWan22(input, availableLoras);

        try {
            const history = await this.client.waitForCompletion(submission.promptId);
            const video = resolveVideoOutput(history, submission.promptId);
            const shot = await getShotById(context.shotId);

            if (!shot) {
                throw new Error(`Shot ${context.shotId} was not found.`);
            }

            const savedVideo = await this.videoAssetService.saveComfyUIVideo({
                projectId: shot.project_id,
                shotNumber: shot.shot_number,
                generationId: context.generationId,
                output: video,
            });

            await updateVideoGeneration(context.generationId, {
                output_video_path: savedVideo.relativePath,
            });

            return {
                ...submission,
                history,
                video: {
                    ...video,
                    outputVideoPath: savedVideo.relativePath,
                },
            };
        } finally {
            await this.cleanupMemory();
        }
    }

    async submitWan2214B(
        input: Wan2214BI2VInput,
    ): Promise<{
        promptId: string;
        mode: "i2v" | "fflf";
    }> {
        const adapter = new Wan2214BI2VAdapter();
        const prepared = adapter.prepare(input);
        const result = await this.client.queuePrompt(prepared.request);
        return {
            promptId: result.prompt_id,
            mode: input.mode,
        };
    }

    async executeWan2214B(
        input: Wan2214BI2VInput,
        context: VideoGenerationExecutionContext,
    ): Promise<{
        promptId: string;
        mode: "i2v" | "fflf";
        history: ComfyUIHistory;
        video: ResolvedComfyUIVideo;
    }> {
        const submission = await this.submitWan2214B(input);

        try {
            const history = await this.client.waitForCompletion(submission.promptId);
            const video = resolveVideoOutput(history, submission.promptId);
            const shot = await getShotById(context.shotId);

            if (!shot) {
                throw new Error(`Shot ${context.shotId} was not found.`);
            }

            const savedVideo = await this.videoAssetService.saveComfyUIVideo({
                projectId: shot.project_id,
                shotNumber: shot.shot_number,
                generationId: context.generationId,
                output: video,
            });

            await updateVideoGeneration(context.generationId, {
                output_video_path: savedVideo.relativePath,
            });

            return {
                ...submission,
                history,
                video: {
                    ...video,
                    outputVideoPath: savedVideo.relativePath,
                },
            };
        } finally {
            await this.cleanupMemory();
        }
    }

    private async cleanupMemory(): Promise<void> {
        try {
            await this.client.freeMemory();
        } catch (error) {
            console.warn(
                "ComfyUI memory cleanup failed after video generation.",
                error,
            );
        }
    }
}
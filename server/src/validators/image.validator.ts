import { z } from "zod";
import { audioTrackTypeSchema } from "./audio.validator.js";
import { videoModelSchema, wanCustomLoraSchema } from "./video-generation.validator.js";

const uuidSchema = z.uuid("Invalid UUID");
const positiveInt = z.number().int().positive();

export const frameTypeSchema = z.enum(["first", "last"]);
export const imageModelFamilySchema = z.enum(["sdxl", "sd15", "flux_schnell"]);

export const imageShotIdParamSchema = z.object({
    shotId: uuidSchema,
});

export const imageGenerationIdParamSchema = z.object({
    generationId: uuidSchema,
});

export const updateShotImageConfigSchema = z
    .object({
        generateFrames: z.boolean().optional(),
        firstFramePrompt: z.string().trim().nullable().optional(),
        lastFramePrompt: z.string().trim().nullable().optional(),
        imageNegativePrompt: z.string().trim().nullable().optional(),
        imageWidth: positiveInt.nullable().optional(),
        imageHeight: positiveInt.nullable().optional(),
        imageSeed: z.number().int().nonnegative().nullable().optional(),
        imageSteps: positiveInt.nullable().optional(),
        imageCfgScale: z.number().finite().min(0).max(30).nullable().optional(),
        imageModelName: imageModelFamilySchema.nullable().optional(),
    })
    .refine((data) => Object.keys(data).length > 0, {
        message: "At least one image configuration field is required",
    });

export const deriveFramePromptsSchema = z.object({
    sceneDescription: z.string().trim().min(1, "Scene description is required"),
    characterAppearance: z.string().trim().nullable().optional(),
    clothing: z.string().trim().nullable().optional(),
    environment: z.string().trim().nullable().optional(),
    lighting: z.string().trim().nullable().optional(),
    weather: z.string().trim().nullable().optional(),
    cameraPerspective: z.string().trim().nullable().optional(),
    artDirection: z.string().trim().nullable().optional(),
    colorGrading: z.string().trim().nullable().optional(),
    sceneObjects: z.string().trim().nullable().optional(),
    firstStateAction: z.string().trim().nullable().optional(),
    lastStateOutcome: z.string().trim().nullable().optional(),
    saveToShot: z.boolean().optional(),
});

export const generateFrameImageSchema = z.object({
    frameType: frameTypeSchema,
    modelId: imageModelFamilySchema.optional(),
    checkpointOverride: z.string().trim().min(1).optional(),
    promptOverride: z.string().trim().min(1).optional(),
    negativePromptOverride: z.string().trim().optional(),
    width: positiveInt.optional(),
    height: positiveInt.optional(),
    seed: z.number().int().nonnegative().optional(),
    steps: positiveInt.optional(),
    cfgScale: z.number().finite().min(0).max(30).optional(),
    referenceImagePath: z.string().trim().min(1).nullable().optional(),
    denoiseStrength: z.number().finite().gt(0).max(1).optional(),
});

export const uploadReplacementFrameSchema = z.object({
    frameType: frameTypeSchema,
    imageBase64: z.string().min(16, "Image data is required"),
    filename: z.string().trim().min(1).optional(),
    approve: z.boolean().optional(),
});

export const activateFrameGenerationSchema = z.object({
    generationId: uuidSchema,
    approve: z.boolean().optional(),
});

export const runSequentialPipelineSchema = z.object({
    runImages: z.boolean().optional(),
    runVideo: z.boolean().optional(),
    videoModel: videoModelSchema.optional(),
    wanOptions: z
        .object({
            mode: z.enum(["t2v", "i2v"]).optional(),
            negativePrompt: z.string().trim().optional(),
            steps: positiveInt.optional(),
            cfg: z.number().finite().positive().optional(),
            samplerName: z.string().trim().min(1).optional(),
            scheduler: z.string().trim().min(1).optional(),
            shift: z.number().finite().positive().optional(),
            speedLoraEnabled: z.boolean().optional(),
            customLoras: z.array(wanCustomLoraSchema).max(3).optional(),
        })
        .optional(),
    audioStages: z.array(audioTrackTypeSchema).optional(),
    mixAudio: z.boolean().optional(),
    muxAudioWithVideo: z.boolean().optional(),
    requireApprovedFrames: z.boolean().optional(),
    videoSeed: z.number().int().nonnegative().optional(),
});

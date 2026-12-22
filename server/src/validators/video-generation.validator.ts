import { z } from 'zod';

const uuidSchema = z.uuid('Invalid UUID');

const videoModeSchema = z.enum(['fflf', 'i2v']);

const positiveIntegerSchema = z.number().int().positive();

const positiveDurationSchema = z.number().finite().positive();

const nullablePathSchema = (fieldName: string) => z
    .string()
    .trim()
    .min(1, `${fieldName} cannot be empty`)
    .nullable()
    .optional();

const generationStatusSchema = z.enum([
    'queued',
    'running',
    'completed',
    'failed',
    'cancelled',
]);

export const createVideoGenerationSchema = z.object({
    shot_id: uuidSchema,

    prompt: z
        .string()
        .trim()
        .min(1, 'Prompt is required'),

    negative_prompt: z
        .string()
        .trim()
        .nullable()
        .optional(),

    input_image_path: z
        .string()
        .trim()
        .min(1, 'Input image path cannot be empty')
        .nullable()
        .optional(),

    last_frame_path: z
        .string()
        .trim()
        .min(1, 'Last frame path cannot be empty')
        .nullable()
        .optional(),

    generation_mode: videoModeSchema.optional(),

    first_frame_path: nullablePathSchema('First frame path'),

    target_last_frame_path: nullablePathSchema('Target last frame path'),

    actual_last_frame_path: nullablePathSchema('Actual last frame path'),

    target_last_frame_generation_id: z
        .uuid('Invalid target last frame generation ID')
        .nullable()
        .optional(),

    width: positiveIntegerSchema.nullable().optional(),

    height: positiveIntegerSchema.nullable().optional(),

    fps: positiveIntegerSchema.nullable().optional(),

    duration_seconds: positiveDurationSchema.nullable().optional(),

    model_name: z
        .string()
        .trim()
        .min(1, 'Model name cannot be empty')
        .nullable()
        .optional(),

    seed: z
        .number()
        .int('Seed must be an integer')
        .nullable()
        .optional(),

    workflow_path: z
        .string()
        .trim()
        .min(1, 'Workflow path cannot be empty')
        .nullable()
        .optional(),

    status: generationStatusSchema.optional(),
});

export const shotIdSchema = z.object({
    shotId: uuidSchema,
});

export const generationIdSchema = z.object({
    generationId: uuidSchema,
});

export const updateVideoGenerationSchema = z
    .object({
        comfyui_job_id: z
            .string()
            .trim()
            .min(1, 'ComfyUI job ID cannot be empty')
            .nullable()
            .optional(),

        status: generationStatusSchema.optional(),

        output_video_path: z
            .string()
            .trim()
            .min(1, 'Output video path cannot be empty')
            .nullable()
            .optional(),

        last_frame_path: z
            .string()
            .trim()
            .min(1, 'Last frame path cannot be empty')
            .nullable()
            .optional(),

        generation_mode: videoModeSchema.optional(),

        first_frame_path: nullablePathSchema('First frame path'),

        target_last_frame_path: nullablePathSchema('Target last frame path'),

        actual_last_frame_path: nullablePathSchema('Actual last frame path'),

        target_last_frame_generation_id: z
            .uuid('Invalid target last frame generation ID')
            .nullable()
            .optional(),

        width: positiveIntegerSchema.nullable().optional(),

        height: positiveIntegerSchema.nullable().optional(),

        fps: positiveIntegerSchema.nullable().optional(),

        duration_seconds: positiveDurationSchema.nullable().optional(),

        queued_at: z
            .string()
            .datetime({ offset: true })
            .nullable()
            .optional(),

        started_at: z
            .string()
            .datetime({ offset: true })
            .nullable()
            .optional(),

        completed_at: z
            .string()
            .datetime({ offset: true })
            .nullable()
            .optional(),

        generation_time_ms: z
            .number()
            .int()
            .nonnegative()
            .nullable()
            .optional(),

        error_message: z
            .string()
            .trim()
            .nullable()
            .optional(),
    })
    .refine(
        (data) => Object.keys(data).length > 0,
        {
            message: 'At least one field is required',
        },
    );

export const videoModelSchema = z.enum(['ltxv', 'wan22_ti2v_5b', 'wan22_14b_i2v']);

export const wanCustomLoraSchema = z.object({
    enabled: z.boolean(),
    loraName: z.string().trim().min(1, 'LoRA filename is required'),
    strength: z.number().finite().min(-2.0).max(2.0).optional(),
});

export const runShotVideoSchema = z.object({
    videoModel: videoModelSchema.optional(),
    promptOverride: z.string().trim().min(1).optional(),
    videoSeed: z.number().int().nonnegative().optional(),
    wanOptions: z
        .object({
            mode: z.enum(['t2v', 'i2v']).optional(),
            negativePrompt: z.string().trim().optional(),
            steps: positiveIntegerSchema.optional(),
            cfg: z.number().finite().positive().optional(),
            samplerName: z.string().trim().min(1).optional(),
            scheduler: z.string().trim().min(1).optional(),
            shift: z.number().finite().positive().optional(),
            speedLoraEnabled: z.boolean().optional(),
            customLoras: z.array(wanCustomLoraSchema).max(3).optional(),
        })
        .optional(),
    wan14bOptions: z
        .object({
            mode: z.enum(['i2v', 'fflf']).optional(),
            negativePrompt: z.string().trim().optional(),
            width: positiveIntegerSchema.optional(),
            height: positiveIntegerSchema.optional(),
            frames: positiveIntegerSchema.optional(),
            fps: positiveIntegerSchema.optional(),
            steps: positiveIntegerSchema.optional(),
            cfg: z.number().finite().positive().optional(),
            samplerName: z.string().trim().min(1).optional(),
            scheduler: z.string().trim().min(1).optional(),
            shift: z.number().finite().positive().optional(),
        })
        .optional(),
});

export type CreateVideoGenerationInput =
    z.infer<typeof createVideoGenerationSchema>;

export type UpdateVideoGenerationInput =
    z.infer<typeof updateVideoGenerationSchema>;

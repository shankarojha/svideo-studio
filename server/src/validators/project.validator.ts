import { z } from 'zod';

const videoModeSchema = z.enum(['fflf', 'i2v']);

const positiveIntegerSchema = z.number().int().positive();

const positiveDurationSchema = z.number().finite().positive();

export const createProjectSchema = z.object({
    name: z
        .string()
        .trim()
        .min(1, 'Project name is required')
        .max(100, 'Project name must be 100 characters or less'),

    description: z
        .string()
        .trim()
        .max(500, 'Project description must be 500 characters or less')
        .optional(),

    default_video_mode: videoModeSchema.optional(),

    default_width: positiveIntegerSchema.nullable().optional(),

    default_height: positiveIntegerSchema.nullable().optional(),

    default_fps: positiveIntegerSchema.nullable().optional(),

    default_duration_seconds: positiveDurationSchema.nullable().optional(),

    initial_reference_asset_id: z.uuid('Invalid reference asset ID').nullable().optional(),
});

export const updateProjectSchema = z
    .object({
        name: z
            .string()
            .trim()
            .min(1, 'Project name is required')
            .max(100, 'Project name must be 100 characters or less')
            .optional(),

        description: z
            .string()
            .trim()
            .max(500, 'Project description must be 500 characters or less')
            .nullable()
            .optional(),

        default_video_mode: videoModeSchema.optional(),

        default_width: positiveIntegerSchema.nullable().optional(),

        default_height: positiveIntegerSchema.nullable().optional(),

        default_fps: positiveIntegerSchema.nullable().optional(),

        default_duration_seconds: positiveDurationSchema.nullable().optional(),

        initial_reference_asset_id: z.uuid('Invalid reference asset ID').nullable().optional(),
    })
    .refine(
        (data) => Object.keys(data).length > 0,
        { message: 'At least one field is required' },
    );

export const projectIdSchema = z.object({
    projectId: z.string().uuid('Invalid project ID'),
});

export type CreateProjectInput = z.infer<typeof createProjectSchema>;

export type UpdateProjectInput = z.infer<typeof updateProjectSchema>;

export type ProjectIdParams = z.infer<typeof projectIdSchema>;

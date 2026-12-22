import { z } from "zod";

const uuidSchema = z.uuid("Invalid UUID");
const volumeSchema = z.number().finite().min(0).max(2.0);
const speedSchema = z.number().finite().gt(0).max(3.0);

export const audioTrackTypeSchema = z.enum([
    "ambience",
    "sfx",
    "dialogue",
    "music",
]);

export const shotIdParamSchema = z.object({
    shotId: uuidSchema,
});

export const generationIdParamSchema = z.object({
    generationId: uuidSchema,
});

export const updateShotAudioConfigSchema = z
    .object({
        generateAmbience: z.boolean().optional(),
        generateSfx: z.boolean().optional(),
        generateDialogue: z.boolean().optional(),
        generateMusic: z.boolean().optional(),
        ambiencePrompt: z.string().trim().nullable().optional(),
        sfxPrompt: z.string().trim().nullable().optional(),
        dialogueText: z.string().trim().nullable().optional(),
        dialogueVoice: z.string().trim().min(1).nullable().optional(),
        dialogueSpeed: speedSchema.optional(),
        musicPrompt: z.string().trim().nullable().optional(),
        audioVolume: volumeSchema.optional(),
        ambienceVolume: volumeSchema.optional(),
        sfxVolume: volumeSchema.optional(),
        dialogueVolume: volumeSchema.optional(),
        musicVolume: volumeSchema.optional(),
    })
    .refine((data) => Object.keys(data).length > 0, {
        message: "At least one audio configuration field is required",
    });

export const generateAudioSchema = z.object({
    audioType: audioTrackTypeSchema,
    promptOverride: z.string().trim().min(1).optional(),
    voiceOverride: z.string().trim().min(1).optional(),
    speedOverride: speedSchema.optional(),
    seed: z.number().int().optional(),
    conditionOnVideo: z.boolean().optional(),
});

export const runAudioPipelineSchema = z.object({
    stages: z.array(audioTrackTypeSchema).min(1),
    conditionOnVideo: z.boolean().optional(),
    mixAfter: z.boolean().optional(),
    muxWithVideoAfter: z.boolean().optional(),
});

export const mixAudioSchema = z.object({
    normalize: z.boolean().optional(),
    trackOverrides: z
        .array(
            z.object({
                generationId: uuidSchema.optional(),
                audioType: audioTrackTypeSchema,
                volume: volumeSchema.optional(),
                offsetMs: z.number().finite().min(0).optional(),
                fadeInMs: z.number().finite().min(0).optional(),
                fadeOutMs: z.number().finite().min(0).optional(),
            }),
        )
        .optional(),
});

export const generateSubtitlesSchema = z.object({
    text: z.string().trim().min(1).max(2000).optional(),
    durationMs: z.number().finite().positive().optional(),
    offsetMs: z.number().finite().min(0).optional(),
});

export const muxAudioSchema = z.object({
    videoPath: z.string().trim().min(1).optional(),
    audioPath: z.string().trim().min(1).optional(),
    subtitlePath: z.string().trim().min(1).optional(),
    subtitleMode: z.enum(["none", "soft", "burn"]).optional(),
    subtitleLanguage: z.string().trim().min(2).max(8).optional(),
    autoGenerateSubtitles: z.boolean().optional(),
});

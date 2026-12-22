import path from "node:path";

import { audioConfig } from "../../config/audio.js";
import { supabase } from "../../config/supabase.js";
import { AppError } from "../../utils/app-error.js";
import type { Database, Json } from "../../types/database.types.js";
import { getShotById, updateShot } from "../shot.service.js";
import { getVideoGenerationsByShotId } from "../video-generation.service.js";
import {
    audioAdapters,
    audioMixerService,
    getAdapterForAudioType,
    KOKORO_SUPPORTED_LANGUAGES,
    KOKORO_VOICES,
    modelLifecycleManager,
    type AudioMixTrackInput,
    type AudioTrackType,
    type ShotAudioConfig,
} from "./index.js";
import { subtitleService, type SubtitleMode } from "./subtitle.service.js";

export type AudioGenerationRow =
    Database["public"]["Tables"]["audio_generations"]["Row"];
type AudioGenerationInsert =
    Database["public"]["Tables"]["audio_generations"]["Insert"];
type AudioGenerationUpdate =
    Database["public"]["Tables"]["audio_generations"]["Update"];

const activeControllers = new Map<string, AbortController>();

function extractShotAudioConfig(shot: Record<string, unknown>): ShotAudioConfig {
    return {
        generateAmbience: Boolean(shot.generate_ambience ?? false),
        generateSfx: Boolean(shot.generate_sfx ?? false),
        generateDialogue: Boolean(shot.generate_dialogue ?? false),
        generateMusic: Boolean(shot.generate_music ?? false),
        ambiencePrompt: (shot.ambience_prompt as string | null) ?? null,
        sfxPrompt: (shot.sfx_prompt as string | null) ?? null,
        dialogueText: (shot.dialogue_text as string | null) ?? null,
        dialogueVoice: (shot.dialogue_voice as string | null) ?? null,
        dialogueSpeed: Number(shot.dialogue_speed ?? 1.0),
        musicPrompt: (shot.music_prompt as string | null) ?? null,
        audioVolume: Number(shot.audio_volume ?? 1.0),
        ambienceVolume: Number(shot.ambience_volume ?? 0.6),
        sfxVolume: Number(shot.sfx_volume ?? 0.8),
        dialogueVolume: Number(shot.dialogue_volume ?? 1.0),
        musicVolume: Number(shot.music_volume ?? 0.4),
    };
}

export async function getAudioSystemStatus() {
    const [models, memory] = await Promise.all([
        Promise.all([...audioAdapters.values()].map((a) => a.getAvailability())),
        modelLifecycleManager.captureMemorySnapshot(),
    ]);

    return {
        lifecycle: modelLifecycleManager.getState(),
        memory,
        requireGpu: audioConfig.requireGpu,
        models,
        kokoroVoices: KOKORO_VOICES,
        kokoroSupportedLanguages: KOKORO_SUPPORTED_LANGUAGES,
        bengaliSupported: false,
    };
}

export async function getShotAudioOverview(shotId: string) {
    const shot = await getShotById(shotId);
    if (!shot) {
        throw new AppError("Shot not found", 404);
    }

    const { data: generations, error } = await supabase
        .from("audio_generations")
        .select("*")
        .eq("shot_id", shotId)
        .order("created_at", { ascending: false });

    if (error) {
        throw new AppError(`Failed to fetch audio generations: ${error.message}`, 500);
    }

    return {
        shotId: shot.id,
        projectId: shot.project_id,
        shotNumber: shot.shot_number,
        durationSeconds: shot.duration_seconds,
        config: extractShotAudioConfig(shot as unknown as Record<string, unknown>),
        generations: generations ?? [],
    };
}

export async function updateShotAudioConfig(
    shotId: string,
    patch: Partial<ShotAudioConfig>,
): Promise<ShotAudioConfig> {
    const updatePayload: Record<string, unknown> = {};

    if (patch.generateAmbience !== undefined) updatePayload.generate_ambience = patch.generateAmbience;
    if (patch.generateSfx !== undefined) updatePayload.generate_sfx = patch.generateSfx;
    if (patch.generateDialogue !== undefined) updatePayload.generate_dialogue = patch.generateDialogue;
    if (patch.generateMusic !== undefined) updatePayload.generate_music = patch.generateMusic;
    if (patch.ambiencePrompt !== undefined) updatePayload.ambience_prompt = patch.ambiencePrompt;
    if (patch.sfxPrompt !== undefined) updatePayload.sfx_prompt = patch.sfxPrompt;
    if (patch.dialogueText !== undefined) updatePayload.dialogue_text = patch.dialogueText;
    if (patch.dialogueVoice !== undefined) updatePayload.dialogue_voice = patch.dialogueVoice;
    if (patch.dialogueSpeed !== undefined) updatePayload.dialogue_speed = patch.dialogueSpeed;
    if (patch.musicPrompt !== undefined) updatePayload.music_prompt = patch.musicPrompt;
    if (patch.audioVolume !== undefined) updatePayload.audio_volume = patch.audioVolume;
    if (patch.ambienceVolume !== undefined) updatePayload.ambience_volume = patch.ambienceVolume;
    if (patch.sfxVolume !== undefined) updatePayload.sfx_volume = patch.sfxVolume;
    if (patch.dialogueVolume !== undefined) updatePayload.dialogue_volume = patch.dialogueVolume;
    if (patch.musicVolume !== undefined) updatePayload.music_volume = patch.musicVolume;

    const updated = await updateShot(shotId, updatePayload);
    return extractShotAudioConfig(updated as unknown as Record<string, unknown>);
}

async function insertAudioGeneration(
    payload: AudioGenerationInsert,
): Promise<AudioGenerationRow> {
    const { data, error } = await supabase
        .from("audio_generations")
        .insert(payload)
        .select()
        .single();

    if (error) {
        throw new AppError(`Failed to create audio generation: ${error.message}`, 500);
    }
    return data;
}

async function patchAudioGeneration(
    generationId: string,
    payload: AudioGenerationUpdate,
): Promise<AudioGenerationRow> {
    const { data, error } = await supabase
        .from("audio_generations")
        .update(payload)
        .eq("id", generationId)
        .select()
        .single();

    if (error) {
        throw new AppError(`Failed to update audio generation: ${error.message}`, 500);
    }
    return data;
}

export function cancelAudioGeneration(generationId: string): boolean {
    const controller = activeControllers.get(generationId);
    if (!controller) return false;
    controller.abort();
    return true;
}

export async function generateSingleAudioTrack(options: {
    shotId: string;
    audioType: AudioTrackType;
    promptOverride?: string;
    voiceOverride?: string;
    speedOverride?: number;
    seed?: number;
    conditionOnVideo?: boolean;
}): Promise<AudioGenerationRow> {
    const shot = await getShotById(options.shotId);
    if (!shot) {
        throw new AppError("Shot not found", 404);
    }

    const config = extractShotAudioConfig(shot as unknown as Record<string, unknown>);
    const adapter = getAdapterForAudioType(options.audioType);

    let prompt = options.promptOverride?.trim() ?? "";
    if (!prompt) {
        if (options.audioType === "ambience") prompt = config.ambiencePrompt ?? "";
        if (options.audioType === "sfx") prompt = config.sfxPrompt ?? "";
        if (options.audioType === "dialogue") prompt = config.dialogueText ?? "";
        if (options.audioType === "music") prompt = config.musicPrompt ?? "";
    }

    if (!prompt) {
        throw new AppError(
            `No prompt/text provided for ${options.audioType} generation.`,
            400,
        );
    }

    const voice = options.voiceOverride ?? config.dialogueVoice ?? audioConfig.kokoro.defaultVoice;
    const speed = options.speedOverride ?? config.dialogueSpeed ?? 1.0;

    // Resolve shot video if conditioning on video is requested (MMAudio).
    let videoPath: string | null = null;
    if (options.conditionOnVideo && (options.audioType === "ambience" || options.audioType === "sfx")) {
        const videoGens = await getVideoGenerationsByShotId(shot.id);
        const latestCompleted = videoGens.find((v) => Boolean(v.output_video_path));
        if (latestCompleted?.output_video_path) {
            videoPath = path.resolve(audioConfig.storageRoot, latestCompleted.output_video_path);
        }
    }

    // Never overwrite previous successful generations: always insert a new history row.
    const row = await insertAudioGeneration({
        shot_id: shot.id,
        audio_type: options.audioType,
        model_name: adapter.name,
        prompt,
        model_config: {
            voice: options.audioType === "dialogue" ? voice : undefined,
            speed: options.audioType === "dialogue" ? speed : undefined,
            videoConditioned: Boolean(videoPath),
            seed: options.seed ?? null,
        } as Json,
        status: "queued",
    });

    const subdir =
        options.audioType === "dialogue"
            ? "voice"
            : options.audioType === "music"
                ? "music"
                : "sfx";

    const relativeOutputPath = path.join(
        "projects",
        shot.project_id,
        "shots",
        String(shot.shot_number),
        subdir,
        `${options.audioType}-${row.id}.wav`,
    );
    const absoluteOutputPath = path.resolve(audioConfig.storageRoot, relativeOutputPath);

    const controller = new AbortController();
    activeControllers.set(row.id, controller);

    try {
        await patchAudioGeneration(row.id, {
            status: "running",
            started_at: new Date().toISOString(),
        });

        const result = await modelLifecycleManager.runExclusive(
            adapter.id,
            row.id,
            () =>
                adapter.generate({
                    generationId: row.id,
                    projectId: shot.project_id,
                    shotId: shot.id,
                    shotNumber: shot.shot_number,
                    audioType: options.audioType,
                    prompt,
                    durationSeconds: Number(shot.duration_seconds) || 5,
                    outputPath: absoluteOutputPath,
                    videoPath,
                    voice,
                    speed,
                    seed: options.seed ?? null,
                    signal: controller.signal,
                }),
            { unloadAfter: true },
        );

        return await patchAudioGeneration(row.id, {
            status: "completed",
            model_name: result.modelName,
            model_config: {
                ...result.modelConfig,
                device: result.device,
                peakVramMb: result.peakVramMb ?? null,
            } as Json,
            file_path: relativeOutputPath,
            duration_ms: result.durationMs,
            completed_at: new Date().toISOString(),
        });
    } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        const isCancelled = controller.signal.aborted;

        await patchAudioGeneration(row.id, {
            status: isCancelled ? "cancelled" : "failed",
            error_message: message,
            completed_at: new Date().toISOString(),
        });
        throw error;
    } finally {
        activeControllers.delete(row.id);
    }
}

export async function mixShotAudio(options: {
    shotId: string;
    trackOverrides?: Array<{
        generationId?: string;
        audioType: AudioTrackType;
        volume?: number;
        offsetMs?: number;
        fadeInMs?: number;
        fadeOutMs?: number;
    }>;
    normalize?: boolean;
}) {
    const overview = await getShotAudioOverview(options.shotId);
    const { config, generations } = overview;

    const latestByType = new Map<AudioTrackType, AudioGenerationRow>();
    for (const g of generations) {
        const t = g.audio_type as AudioTrackType;
        if (g.status === "completed" && g.file_path && !latestByType.has(t)) {
            latestByType.set(t, g);
        }
    }

    const volumeMap: Record<AudioTrackType, number> = {
        ambience: config.ambienceVolume,
        sfx: config.sfxVolume,
        dialogue: config.dialogueVolume,
        music: config.musicVolume,
    };

    const tracks: AudioMixTrackInput[] = [];

    if (options.trackOverrides && options.trackOverrides.length > 0) {
        for (const item of options.trackOverrides) {
            const gen = item.generationId
                ? generations.find((g) => g.id === item.generationId && g.file_path)
                : latestByType.get(item.audioType);
            if (!gen?.file_path) continue;
            tracks.push({
                audioType: item.audioType,
                filePath: path.resolve(audioConfig.storageRoot, gen.file_path),
                volume: item.volume ?? volumeMap[item.audioType],
                offsetMs: item.offsetMs ?? 0,
                fadeInMs: item.fadeInMs ?? 0,
                fadeOutMs: item.fadeOutMs ?? 0,
            });
        }
    } else {
        for (const [audioType, gen] of latestByType.entries()) {
            if (!gen.file_path) continue;
            tracks.push({
                audioType,
                filePath: path.resolve(audioConfig.storageRoot, gen.file_path),
                volume: volumeMap[audioType],
                offsetMs: 0,
                fadeInMs: audioType === "music" ? 400 : 100,
                fadeOutMs: audioType === "music" ? 600 : 150,
            });
        }
    }

    const relativeMixPath = path.join(
        "projects",
        overview.projectId,
        "shots",
        String(overview.shotNumber),
        "audio",
        `mix-${Date.now()}.wav`,
    );
    const absoluteMixPath = path.resolve(audioConfig.storageRoot, relativeMixPath);

    const mixed = await audioMixerService.mixTracks({
        tracks,
        targetDurationSeconds: Number(overview.durationSeconds) || 5,
        masterVolume: config.audioVolume,
        outputPath: absoluteMixPath,
        normalize: options.normalize ?? true,
    });

    return {
        relativePath: relativeMixPath,
        absolutePath: mixed.outputPath,
        durationMs: mixed.durationMs,
        trackCount: mixed.trackCount,
    };
}

export async function generateShotSubtitles(options: {
    shotId: string;
    text?: string;
    durationMs?: number;
    offsetMs?: number;
}) {
    const overview = await getShotAudioOverview(options.shotId);
    const text = (options.text ?? overview.config.dialogueText ?? "").trim();
    if (!text) {
        throw new AppError(
            "Dialogue text is empty. Enter dialogue text before generating subtitles.",
            400,
        );
    }

    const latestDialogue = overview.generations.find(
        (g) => g.audio_type === "dialogue" && g.status === "completed",
    );
    const durationMs =
        options.durationMs ??
        latestDialogue?.duration_ms ??
        (Number(overview.durationSeconds) || 5) * 1000;

    const relativeDir = path.join(
        "projects",
        overview.projectId,
        "shots",
        String(overview.shotNumber),
        "audio",
    );
    const absoluteDir = path.resolve(audioConfig.storageRoot, relativeDir);
    const baseName = `subtitles-${Date.now()}`;

    const generated = await subtitleService.generateSubtitles({
        text,
        durationMs,
        offsetMs: options.offsetMs ?? 0,
        outputDir: absoluteDir,
        baseName,
    });

    return {
        relativeSrtPath: path.join(relativeDir, `${baseName}.srt`),
        relativeVttPath: path.join(relativeDir, `${baseName}.vtt`),
        absoluteSrtPath: generated.srtPath,
        absoluteVttPath: generated.vttPath,
        srtContent: generated.srtContent,
        vttContent: generated.vttContent,
        cues: generated.cues,
    };
}

export async function muxShotAudioWithVideo(options: {
    shotId: string;
    videoPath?: string;
    audioPath?: string;
    subtitlePath?: string;
    subtitleMode?: SubtitleMode;
    subtitleLanguage?: string;
    autoGenerateSubtitles?: boolean;
}) {
    const overview = await getShotAudioOverview(options.shotId);

    let resolvedVideoPath = options.videoPath
        ? path.resolve(audioConfig.storageRoot, options.videoPath)
        : null;

    if (!resolvedVideoPath) {
        const videoGens = await getVideoGenerationsByShotId(options.shotId);
        const latestVideo = videoGens.find((v) => Boolean(v.output_video_path));
        if (!latestVideo?.output_video_path) {
            throw new AppError("No completed video generation found for this shot.", 404);
        }
        resolvedVideoPath = path.resolve(audioConfig.storageRoot, latestVideo.output_video_path);
    }

    let resolvedAudioPath = options.audioPath
        ? path.resolve(audioConfig.storageRoot, options.audioPath)
        : null;

    if (!resolvedAudioPath) {
        const mixed = await mixShotAudio({ shotId: options.shotId });
        resolvedAudioPath = mixed.absolutePath;
    }

    const relativeFinalPath = path.join(
        "projects",
        overview.projectId,
        "shots",
        String(overview.shotNumber),
        "video",
        `final-with-audio-${Date.now()}.mp4`,
    );
    const absoluteFinalPath = path.resolve(audioConfig.storageRoot, relativeFinalPath);

    const subtitleMode: SubtitleMode = options.subtitleMode ?? "none";
    let resolvedSubtitlePath = options.subtitlePath
        ? path.resolve(audioConfig.storageRoot, options.subtitlePath)
        : undefined;
    let relativeSubtitlePath = options.subtitlePath;

    if (
        subtitleMode !== "none" &&
        !resolvedSubtitlePath &&
        (options.autoGenerateSubtitles ?? true) &&
        overview.config.dialogueText?.trim()
    ) {
        const subResult = await generateShotSubtitles({ shotId: options.shotId });
        resolvedSubtitlePath = subResult.absoluteSrtPath;
        relativeSubtitlePath = subResult.relativeSrtPath;
    }

    const inferredLang =
        options.subtitleLanguage ??
        (overview.config.dialogueVoice?.startsWith("h") ? "hin" : "eng");

    const muxed = await audioMixerService.muxWithVideo({
        videoPath: resolvedVideoPath,
        audioPath: resolvedAudioPath,
        outputPath: absoluteFinalPath,
        subtitlePath: resolvedSubtitlePath,
        subtitleMode,
        subtitleLanguage: inferredLang,
    });

    return {
        relativePath: relativeFinalPath,
        absolutePath: muxed.outputPath,
        durationMs: muxed.durationMs,
        subtitleMode,
        relativeSubtitlePath,
    };
}

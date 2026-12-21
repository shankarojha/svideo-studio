import {
    generateSingleAudioTrack,
    getShotAudioOverview,
    mixShotAudio,
    muxShotAudioWithVideo,
} from "./audio-generation.service.js";
import type { AudioTrackType } from "./audio.types.js";

export interface RunShotAudioPipelineOptions {
    shotId: string;
    stages: AudioTrackType[];
    conditionOnVideo?: boolean;
    mixAfter?: boolean;
    muxWithVideoAfter?: boolean;
}

export interface ShotAudioStageResult {
    stage: AudioTrackType;
    status: "completed" | "failed" | "skipped";
    generationId?: string;
    filePath?: string | null;
    error?: string;
}

/**
 * Runs selected audio generation stages sequentially for a shot.
 *
 * Each stage executes inside ModelLifecycleManager.runExclusive(...),
 * guaranteeing the previous model is unloaded and GPU memory released
 * before the next model is loaded. Failures in one audio stage do not
 * corrupt the shot's existing video or previous successful generations.
 */
export async function runShotAudioPipeline(
    options: RunShotAudioPipelineOptions,
): Promise<{
    shotId: string;
    stages: ShotAudioStageResult[];
    mix?: Awaited<ReturnType<typeof mixShotAudio>>;
    mux?: Awaited<ReturnType<typeof muxShotAudioWithVideo>>;
}> {
    const overview = await getShotAudioOverview(options.shotId);
    const results: ShotAudioStageResult[] = [];
    const orderedStages: AudioTrackType[] = [
        "ambience",
        "sfx",
        "dialogue",
        "music",
    ].filter((s): s is AudioTrackType => options.stages.includes(s as AudioTrackType));

    for (const stage of orderedStages) {
        try {
            const generation = await generateSingleAudioTrack({
                shotId: overview.shotId,
                audioType: stage,
                conditionOnVideo: options.conditionOnVideo ?? true,
            });
            results.push({
                stage,
                status: "completed",
                generationId: generation.id,
                filePath: generation.file_path,
            });
        } catch (error) {
            results.push({
                stage,
                status: "failed",
                error: error instanceof Error ? error.message : String(error),
            });
        }
    }

    const anySucceeded = results.some((r) => r.status === "completed");
    let mix: Awaited<ReturnType<typeof mixShotAudio>> | undefined;
    let mux: Awaited<ReturnType<typeof muxShotAudioWithVideo>> | undefined;

    if (anySucceeded && options.mixAfter) {
        mix = await mixShotAudio({ shotId: options.shotId });
        if (options.muxWithVideoAfter) {
            mux = await muxShotAudioWithVideo({
                shotId: options.shotId,
                audioPath: mix.relativePath,
            });
        }
    }

    return {
        shotId: options.shotId,
        stages: results,
        ...(mix ? { mix } : {}),
        ...(mux ? { mux } : {}),
    };
}

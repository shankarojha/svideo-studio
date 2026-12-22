import { copyFile, mkdir, rename, rm } from "node:fs/promises";
import path from "node:path";

import { AppError } from "../../utils/app-error.js";
import { runSubprocess } from "./subprocess.utils.js";
import type { AudioMixTrackInput } from "./audio.types.js";

export interface MixAudioOptions {
    tracks: AudioMixTrackInput[];
    targetDurationSeconds: number;
    masterVolume?: number;
    outputPath: string;
    normalize?: boolean;
}

export interface MixAudioResult {
    outputPath: string;
    durationMs: number;
    trackCount: number;
}

export interface MuxAudioWithVideoOptions {
    videoPath: string;
    audioPath: string;
    outputPath: string;
    subtitlePath?: string | undefined;
    subtitleMode?: "none" | "soft" | "burn" | undefined;
    subtitleLanguage?: string | undefined;
}

export class AudioMixerService {
    constructor(
        private readonly ffmpegBin: string,
        private readonly ffprobeBin: string,
    ) {}

    async probeDurationMs(filePath: string): Promise<number> {
        const result = await runSubprocess({
            command: this.ffprobeBin,
            args: [
                "-v",
                "error",
                "-show_entries",
                "format=duration",
                "-of",
                "default=noprint_wrappers=1:nokey=1",
                filePath,
            ],
            label: "ffprobe",
        });

        const seconds = Number(result.stdout.trim());
        if (!Number.isFinite(seconds) || seconds < 0) {
            throw new AppError(`Could not determine duration for ${filePath}`, 500);
        }
        return Math.round(seconds * 1000);
    }

    async mixTracks(options: MixAudioOptions): Promise<MixAudioResult> {
        const activeTracks = options.tracks.filter(
            (t) => t.volume > 0 && Boolean(t.filePath),
        );

        if (activeTracks.length === 0) {
            throw new AppError("At least one active audio track is required to mix.", 400);
        }

        if (!Number.isFinite(options.targetDurationSeconds) || options.targetDurationSeconds <= 0) {
            throw new AppError("targetDurationSeconds must be greater than zero.", 400);
        }

        const targetDuration = options.targetDurationSeconds;
        const masterVolume = options.masterVolume ?? 1.0;
        const outputPath = path.resolve(options.outputPath);
        await mkdir(path.dirname(outputPath), { recursive: true });

        const tmpOutput = `${outputPath}.tmp.wav`;
        const args: string[] = ["-y"];

        for (const track of activeTracks) {
            args.push("-i", path.resolve(track.filePath));
        }

        const filterParts: string[] = [];
        const mixInputs: string[] = [];

        activeTracks.forEach((track, idx) => {
            const chain: string[] = [
                `aformat=sample_rates=48000:channel_layouts=stereo`,
            ];

            if (track.offsetMs && track.offsetMs > 0) {
                const ms = Math.round(track.offsetMs);
                chain.push(`adelay=${ms}|${ms}`);
            }

            // Pad short tracks with silence and trim long tracks to target shot duration.
            chain.push(`apad=whole_dur=${targetDuration.toFixed(3)}`);
            chain.push(`atrim=0:${targetDuration.toFixed(3)}`);
            chain.push("asetpts=PTS-STARTPTS");

            const vol = Math.max(0, Math.min(2, track.volume));
            chain.push(`volume=${vol.toFixed(3)}`);

            if (track.fadeInMs && track.fadeInMs > 0) {
                const fadeInSec = Math.min(targetDuration, track.fadeInMs / 1000);
                chain.push(`afade=t=in:st=0:d=${fadeInSec.toFixed(3)}`);
            }

            if (track.fadeOutMs && track.fadeOutMs > 0) {
                const fadeOutSec = Math.min(targetDuration, track.fadeOutMs / 1000);
                const fadeStart = Math.max(0, targetDuration - fadeOutSec);
                chain.push(`afade=t=out:st=${fadeStart.toFixed(3)}:d=${fadeOutSec.toFixed(3)}`);
            }

            filterParts.push(`[${idx}:a]${chain.join(",")}[t${idx}]`);
            mixInputs.push(`[t${idx}]`);
        });

        const finalChain: string[] = [];
        if (activeTracks.length === 1) {
            finalChain.push(`${mixInputs[0]}volume=${Math.max(0, Math.min(2, masterVolume)).toFixed(3)}`);
        } else {
            finalChain.push(
                `${mixInputs.join("")}amix=inputs=${activeTracks.length}:duration=longest:dropout_transition=0:normalize=0`,
            );
            finalChain.push(`volume=${Math.max(0, Math.min(2, masterVolume)).toFixed(3)}`);
        }

        if (options.normalize !== false) {
            finalChain.push("alimiter=limit=0.95:attack=5:release=50");
        }

        filterParts.push(`${finalChain.join(",")}[outa]`);

        args.push(
            "-filter_complex",
            filterParts.join(";"),
            "-map",
            "[outa]",
            "-t",
            targetDuration.toFixed(3),
            "-c:a",
            "pcm_s16le",
            "-ar",
            "48000",
            "-ac",
            "2",
            tmpOutput,
        );

        try {
            await runSubprocess({
                command: this.ffmpegBin,
                args,
                label: "ffmpeg mix",
            });
            await rename(tmpOutput, outputPath);
        } catch (error) {
            await rm(tmpOutput, { force: true }).catch(() => {});
            throw error;
        }

        const durationMs = await this.probeDurationMs(outputPath);

        return {
            outputPath,
            durationMs,
            trackCount: activeTracks.length,
        };
    }

    /**
     * Combines an audio mix with a video file, optionally adding soft or burned-in subtitles.
     * Uses stream copy (-c:v copy) unless burned-in subtitles are explicitly requested.
     * Writes atomically to a temp file so failures never corrupt the source video.
     */
    async muxWithVideo(options: MuxAudioWithVideoOptions): Promise<{
        outputPath: string;
        durationMs: number;
    }> {
        const videoPath = path.resolve(options.videoPath);
        const audioPath = path.resolve(options.audioPath);
        const outputPath = path.resolve(options.outputPath);
        const subtitleMode = options.subtitleMode ?? "none";
        const subtitlePath =
            options.subtitlePath && subtitleMode !== "none"
                ? path.resolve(options.subtitlePath)
                : undefined;
        const subtitleLang = options.subtitleLanguage ?? "hin";

        await mkdir(path.dirname(outputPath), { recursive: true });
        const tmpOutput = `${outputPath}.tmp.mp4`;

        const args: string[] = ["-y", "-i", videoPath, "-i", audioPath];

        if (subtitlePath && subtitleMode === "soft") {
            args.push(
                "-i",
                subtitlePath,
                "-map",
                "0:v:0",
                "-map",
                "1:a:0",
                "-map",
                "2:s:0",
                "-c:v",
                "copy",
                "-c:a",
                "aac",
                "-b:a",
                "192k",
                "-c:s",
                "mov_text",
                `-metadata:s:s:0`,
                `language=${subtitleLang}`,
            );
        } else if (subtitlePath && subtitleMode === "burn") {
            // Escape special characters for ffmpeg's subtitles filtergraph option
            const escapedSubPath = subtitlePath
                .replace(/\\/g, "\\\\")
                .replace(/:/g, "\\:")
                .replace(/'/g, "\\'");
            args.push(
                "-vf",
                `subtitles=${escapedSubPath}:force_style='FontSize=20,Outline=2'`,
                "-map",
                "0:v:0",
                "-map",
                "1:a:0",
                "-c:v",
                "libx264",
                "-crf",
                "18",
                "-preset",
                "medium",
                "-pix_fmt",
                "yuv420p",
                "-c:a",
                "aac",
                "-b:a",
                "192k",
            );
        } else {
            args.push(
                "-map",
                "0:v:0",
                "-map",
                "1:a:0",
                "-c:v",
                "copy",
                "-c:a",
                "aac",
                "-b:a",
                "192k",
            );
        }

        const videoDurationMs = await this.probeDurationMs(videoPath);
        const videoDurationSec = Math.max(0.1, videoDurationMs / 1000);

        if (subtitlePath && subtitleMode === "soft") {
            args.push(
                "-t",
                videoDurationSec.toFixed(3),
                "-movflags",
                "+faststart",
                tmpOutput,
            );
        } else {
            args.push("-shortest", "-movflags", "+faststart", tmpOutput);
        }

        try {
            await runSubprocess({
                command: this.ffmpegBin,
                args,
                label: "ffmpeg mux",
            });

            if (path.resolve(tmpOutput) !== outputPath) {
                await rename(tmpOutput, outputPath);
            }
        } catch (error) {
            await rm(tmpOutput, { force: true }).catch(() => {});
            throw error;
        }

        const durationMs = await this.probeDurationMs(outputPath);
        return { outputPath, durationMs };
    }

    async copyVideoSafe(sourcePath: string, destPath: string): Promise<void> {
        await mkdir(path.dirname(path.resolve(destPath)), { recursive: true });
        await copyFile(path.resolve(sourcePath), path.resolve(destPath));
    }
}

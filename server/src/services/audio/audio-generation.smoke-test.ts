import fs from "node:fs";
import path from "node:path";

import { audioConfig } from "../../config/audio.js";
import {
    audioMixerService,
    kokoroAdapter,
    KOKORO_VOICES,
    mmaudioAdapter,
    modelLifecycleManager,
} from "./index.js";
import { runSubprocess } from "./subprocess.utils.js";

const dryRun = process.argv.includes("--dry-run");

const storageDir = path.resolve(process.cwd(), "storage", "smoke-test-audio");
const sampleVideoPath = process.env.AUDIO_SMOKE_VIDEO_PATH ?? "";

const ambiencePrompt =
    process.env.AUDIO_SMOKE_AMBIENCE_PROMPT ??
    "Heavy coastal wind crashing against wet stone cliffs, distant ocean waves and low foghorn echo";
const sfxPrompt =
    process.env.AUDIO_SMOKE_SFX_PROMPT ??
    "Heavy rain hitting a glass lantern and wet cobblestones, crisp thunder rumble in the distance";
const dialogueText =
    process.env.AUDIO_SMOKE_DIALOGUE_TEXT ??
    "The storm reached the harbor before midnight, and the lighthouse beam was our only guide.";
const dialogueVoice =
    process.env.AUDIO_SMOKE_VOICE ?? audioConfig.kokoro.defaultVoice;
const durationSeconds = Number(process.env.AUDIO_SMOKE_DURATION ?? 5);

async function createSyntheticReferenceAudio(outputPath: string, freqHz: number): Promise<void> {
    await fs.promises.mkdir(path.dirname(outputPath), { recursive: true });
    await runSubprocess({
        command: audioConfig.ffmpegBin,
        args: [
            "-y",
            "-f",
            "lavfi",
            "-i",
            `sine=frequency=${freqHz}:duration=${durationSeconds}`,
            "-c:a",
            "pcm_s16le",
            outputPath,
        ],
        label: "ffmpeg test tone",
    });
}

async function main(): Promise<void> {
    console.log("========== AUDIO GENERATION SMOKE TEST ==========");
    console.log(`Storage dir: ${storageDir}`);
    console.log(`Duration:    ${durationSeconds}s`);
    console.log(`Require GPU: ${audioConfig.requireGpu}`);

    const [mmaudioStatus, kokoroStatus] = await Promise.all([
        mmaudioAdapter.getAvailability(),
        kokoroAdapter.getAvailability(),
    ]);

    console.log("\n--- Adapter Availability ---");
    console.log(
        `MMAudio: available=${mmaudioStatus.available} (${mmaudioStatus.reason ?? "ready"})`,
    );
    console.log(
        `Kokoro:  available=${kokoroStatus.available} (${kokoroStatus.reason ?? "ready"}) | voices=${KOKORO_VOICES.length}`,
    );

    if (dryRun) {
        console.log("\nDry run requested (--dry-run). Prompts & config validated.");
        return;
    }

    await fs.promises.mkdir(storageDir, { recursive: true });
    const runId = String(Date.now());
    const generatedTracks: Array<{
        audioType: "ambience" | "sfx" | "dialogue";
        filePath: string;
        volume: number;
    }> = [];

    try {
        if (mmaudioStatus.available) {
            const ambiencePath = path.join(storageDir, `ambience-${runId}.wav`);
            const ambRes = await modelLifecycleManager.runExclusive(
                "mmaudio",
                `${runId}-amb`,
                () =>
                    mmaudioAdapter.generate({
                        generationId: `${runId}-amb`,
                        projectId: "smoke-test",
                        shotId: "smoke-test",
                        shotNumber: 1,
                        audioType: "ambience",
                        prompt: ambiencePrompt,
                        durationSeconds,
                        outputPath: ambiencePath,
                        videoPath: sampleVideoPath || null,
                    }),
                { unloadAfter: true },
            );
            console.log("MMAudio ambience saved:", ambRes.outputPath, `(${ambRes.durationMs}ms, device=${ambRes.device})`);
            generatedTracks.push({ audioType: "ambience", filePath: ambRes.outputPath, volume: 0.65 });

            const sfxPath = path.join(storageDir, `sfx-${runId}.wav`);
            const sfxRes = await modelLifecycleManager.runExclusive(
                "mmaudio",
                `${runId}-sfx`,
                () =>
                    mmaudioAdapter.generate({
                        generationId: `${runId}-sfx`,
                        projectId: "smoke-test",
                        shotId: "smoke-test",
                        shotNumber: 1,
                        audioType: "sfx",
                        prompt: sfxPrompt,
                        durationSeconds,
                        outputPath: sfxPath,
                        videoPath: sampleVideoPath || null,
                    }),
                { unloadAfter: true },
            );
            console.log("MMAudio SFX saved:", sfxRes.outputPath, `(${sfxRes.durationMs}ms, device=${sfxRes.device})`);
            generatedTracks.push({ audioType: "sfx", filePath: sfxRes.outputPath, volume: 0.85 });
        } else {
            console.warn("\n[SKIP] MMAudio not enabled/installed yet — skipping MMAudio GPU test.");
        }

        if (kokoroStatus.available) {
            const dialoguePath = path.join(storageDir, `dialogue-${runId}.wav`);
            const dlgRes = await modelLifecycleManager.runExclusive(
                "kokoro",
                `${runId}-dlg`,
                () =>
                    kokoroAdapter.generate({
                        generationId: `${runId}-dlg`,
                        projectId: "smoke-test",
                        shotId: "smoke-test",
                        shotNumber: 1,
                        audioType: "dialogue",
                        prompt: dialogueText,
                        durationSeconds,
                        outputPath: dialoguePath,
                        voice: dialogueVoice,
                        speed: 1.0,
                    }),
                { unloadAfter: true },
            );
            console.log("Kokoro dialogue saved:", dlgRes.outputPath, `(${dlgRes.durationMs}ms, device=${dlgRes.device})`);
            generatedTracks.push({ audioType: "dialogue", filePath: dlgRes.outputPath, volume: 1.0 });
        } else {
            console.warn("[SKIP] Kokoro not enabled/installed yet — skipping Kokoro GPU test.");
        }

        // Verify FFmpeg AudioMixerService even if AI audio models aren't installed yet.
        if (generatedTracks.length === 0) {
            console.log("\nCreating temporary synthetic test tones to verify FFmpeg mixing...");
            const toneA = path.join(storageDir, `tone-amb-${runId}.wav`);
            const toneB = path.join(storageDir, `tone-dlg-${runId}.wav`);
            await createSyntheticReferenceAudio(toneA, 196);
            await createSyntheticReferenceAudio(toneB, 330);
            generatedTracks.push(
                { audioType: "ambience", filePath: toneA, volume: 0.5 },
                { audioType: "dialogue", filePath: toneB, volume: 0.9 },
            );
        }

        const mixPath = path.join(storageDir, `mix-${runId}.wav`);
        const mixed = await audioMixerService.mixTracks({
            tracks: generatedTracks.map((t) => ({
                ...t,
                fadeInMs: 150,
                fadeOutMs: 250,
            })),
            targetDurationSeconds: durationSeconds,
            masterVolume: 1.0,
            outputPath: mixPath,
            normalize: true,
        });
        console.log("\nMixed audio saved:", mixed.outputPath, `(${mixed.durationMs}ms, tracks=${mixed.trackCount})`);

        if (sampleVideoPath && fs.existsSync(sampleVideoPath)) {
            const muxPath = path.join(storageDir, `muxed-${runId}.mp4`);
            const muxed = await audioMixerService.muxWithVideo({
                videoPath: sampleVideoPath,
                audioPath: mixed.outputPath,
                outputPath: muxPath,
            });
            console.log("Muxed video saved:", muxed.outputPath, `(${muxed.durationMs}ms)`);
        }

        console.log("\n========== AUDIO SMOKE TEST COMPLETED ==========");
    } catch (error) {
        console.error("\n========== AUDIO SMOKE TEST FAILED ==========");
        console.error(error instanceof Error ? error.stack ?? error.message : String(error));
        process.exitCode = 1;
    }
}

await main();

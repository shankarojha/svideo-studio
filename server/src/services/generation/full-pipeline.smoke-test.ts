import "dotenv/config";
import fs from "node:fs";
import path from "node:path";

import { imageConfig, type ImageModelFamily } from "../../config/image.js";
import { comfyUIClient } from "../comfyui/comfyui.instance.js";
import { resolveVideoOutput } from "../comfyui/comfyui.output.js";
import { videoWorkflowRegistry } from "../comfyui/workflows/index.js";
import {
    audioMixerService,
    kokoroAdapter,
    mmaudioAdapter,
    modelLifecycleManager,
} from "../audio/index.js";
import { subtitleService, type SubtitleMode } from "../audio/subtitle.service.js";
import { buildContinuityFramePrompts } from "../image/image-prompt.service.js";
import { ImageStorageService } from "../image/image-storage.service.js";
import {
    getImageWorkflowAdapter,
    resolveImageOutput,
} from "../image/image-workflow.adapter.js";

const dryRun = process.argv.includes("--dry-run");

const imageModelId = (process.env.PIPELINE_IMAGE_MODEL ?? "sdxl") as ImageModelFamily;
const imageProfile =
    imageConfig.models.find((m) => m.id === imageModelId) ?? imageConfig.models[0]!;
const imageCheckpoint =
    process.env.PIPELINE_IMAGE_CHECKPOINT ?? imageProfile.configuredCheckpoint;

const videoMode = (process.env.PIPELINE_VIDEO_MODE ?? "fflf") as "fflf" | "i2v";
const imageWidth = Number(process.env.PIPELINE_IMAGE_WIDTH ?? (imageProfile.id === "sd15" ? 768 : 1024));
const imageHeight = Number(process.env.PIPELINE_IMAGE_HEIGHT ?? (imageProfile.id === "sd15" ? 448 : 576));
const videoWidth = Number(process.env.PIPELINE_VIDEO_WIDTH ?? 640);
const videoHeight = Number(process.env.PIPELINE_VIDEO_HEIGHT ?? 384);
const videoFps = Number(process.env.PIPELINE_VIDEO_FPS ?? 24);
const videoDuration = Number(process.env.PIPELINE_VIDEO_DURATION ?? 5);

// Fresh scene prompt (distinct from Dow Hill) testing continuity across Image -> Video -> Audio.
const scenePrompts = buildContinuityFramePrompts({
    sceneDescription:
        "A weathered stone lighthouse overlooking a stormy dark ocean at dusk with crashing white waves below",
    characterAppearance: "a lone lighthouse keeper",
    clothing: "a heavy yellow rain slicker and dark boots",
    environment: "wet cobblestone cliff path, iron railing, glowing warm lantern on the lighthouse tower",
    lighting: "cool twilight storm clouds contrasted with warm golden lighthouse beam",
    weather: "heavy sea spray, wind-blown rain, swirling mist",
    cameraPerspective: "wide low-angle cinematic tracking shot",
    artDirection: "photorealistic 35mm cinema, dramatic contrast, crisp water droplets",
    colorGrading: "deep teal storm blues and warm amber lantern highlights",
    firstStateAction:
        "standing near the cliff railing holding a lit storm lantern, looking out toward the dark sea",
    lastStateOutcome:
        "walking steadily along the wet stone path toward the lighthouse door as wind blows the coat hem and waves crash higher",
});

const videoMotionPrompt =
    "Slow cinematic push-in along the wet stone cliff path toward the weathered lighthouse during a coastal storm at dusk. " +
    "The keeper in a yellow rain slicker walks carefully toward the lighthouse door holding a glowing lantern, " +
    "wind whips rain across the frame, and white ocean waves crash against the dark rocks below.";

const ambiencePrompt =
    "Roaring coastal storm wind, crashing ocean waves against dark stone cliffs, steady rain on cobblestones";
const sfxPrompt =
    "Heavy boots stepping on wet stone path, metal lantern creaking in the wind";
const dialogueText =
    "Hold fast to the rail. The tide rises faster than the fog clears.";

const runRoot = path.resolve(process.cwd(), "storage", "smoke-test-pipeline");
const imageStorage = new ImageStorageService(comfyUIClient, runRoot);

async function fetchInstalledCheckpoints(): Promise<string[]> {
    const info = await comfyUIClient.getObjectInfo("CheckpointLoaderSimple");
    const node = info.CheckpointLoaderSimple as
        | { input?: { required?: { ckpt_name?: unknown[] } } }
        | undefined;
    const raw = node?.input?.required?.ckpt_name?.[0];
    return Array.isArray(raw) ? raw.map(String) : [];
}

async function main(): Promise<void> {
    console.log("========== FULL SEQUENTIAL PIPELINE SMOKE TEST ==========");
    console.log(`Image model: ${imageProfile.id} (${imageCheckpoint}) @ ${imageWidth}x${imageHeight}`);
    console.log(`Video model: ltxv-2b-0.9.8-distilled (${videoMode}) @ ${videoWidth}x${videoHeight}, ${videoDuration}s @ ${videoFps}fps`);
    console.log("\nFirst Frame Prompt:\n ", scenePrompts.firstFramePrompt);
    console.log("\nLast Frame Prompt:\n ", scenePrompts.lastFramePrompt);
    console.log("\nVideo Prompt:\n ", videoMotionPrompt);
    console.log("\nAudio Prompts:");
    console.log("  Ambience:", ambiencePrompt);
    console.log("  SFX:     ", sfxPrompt);
    console.log("  Dialogue:", dialogueText);

    const imgAdapter = getImageWorkflowAdapter(imageProfile.id);
    const firstImgPrep = imgAdapter.prepare({
        modelId: imageProfile.id,
        checkpointName: imageCheckpoint,
        positivePrompt: scenePrompts.firstFramePrompt,
        negativePrompt: scenePrompts.negativePrompt,
        width: imageWidth,
        height: imageHeight,
        seed: 777001,
        steps: imageProfile.defaultSteps,
        cfgScale: imageProfile.defaultCfgScale,
    });
    const lastImgPrep = imgAdapter.prepare({
        modelId: imageProfile.id,
        checkpointName: imageCheckpoint,
        positivePrompt: scenePrompts.lastFramePrompt,
        negativePrompt: scenePrompts.negativePrompt,
        width: imageWidth,
        height: imageHeight,
        seed: 777002,
        steps: imageProfile.defaultSteps,
        cfgScale: imageProfile.defaultCfgScale,
        referenceImageFilename: "first.png",
        denoiseStrength: 0.62,
    });

    const vidPreview =
        videoMode === "fflf"
            ? videoWorkflowRegistry.get("fflf").prepare({
                  mode: "fflf",
                  prompt: videoMotionPrompt,
                  firstFrame: { filename: "first.png", type: "input" },
                  targetLastFrame: { filename: "last.png", type: "input" },
                  width: videoWidth,
                  height: videoHeight,
                  fps: videoFps,
                  durationSeconds: videoDuration,
                  seed: 888001,
              })
            : videoWorkflowRegistry.get("i2v").prepare({
                  mode: "i2v",
                  prompt: videoMotionPrompt,
                  firstFrame: { filename: "first.png", type: "input" },
                  width: videoWidth,
                  height: videoHeight,
                  fps: videoFps,
                  durationSeconds: videoDuration,
                  seed: 888001,
              });

    console.log(
        `\nPrepared workflows: imgFirst=${firstImgPrep.workflowFile}, imgLast=${lastImgPrep.workflowFile}, videoMode=${vidPreview.mode}`,
    );

    if (dryRun) {
        console.log("Dry run requested (--dry-run). Skipping GPU execution.");
        return;
    }

    const runId = String(Date.now());
    const outDir = path.join(runRoot, runId);
    await fs.promises.mkdir(outDir, { recursive: true });

    try {
        await modelLifecycleManager.assertComfyUIGpuReady();
        const checkpoints = await fetchInstalledCheckpoints();

        if (!checkpoints.includes(imageCheckpoint)) {
            throw new Error(
                `Image checkpoint "${imageCheckpoint}" is not installed in ComfyUI. ` +
                `Installed checkpoints: [${checkpoints.join(", ") || "none"}].`,
            );
        }

        // ------------------------------------------------------------------
        // STAGE 1: Image Generation (First + Last) -> Unload & Verify
        // ------------------------------------------------------------------
        console.log("\n[Stage 1/3] Generating First & Last Frames...");
        const { firstPath, lastPath } = await modelLifecycleManager.runExclusive(
            imageProfile.id,
            `${runId}-img`,
            async () => {
                const q1 = await comfyUIClient.queuePrompt(firstImgPrep.request);
                const waitOptions = { timeoutMs: 30 * 60 * 1000 };
const h1 = await comfyUIClient.waitForCompletion(q1.prompt_id, waitOptions);
                const out1 = resolveImageOutput(h1, q1.prompt_id);
                const saved1 = await imageStorage.saveFromComfyUI({
                    projectId: "pipeline-smoke",
                    shotNumber: 1,
                    generationId: `${runId}-first`,
                    frameType: "first",
                    output: out1,
                });
                console.log("  Saved First Frame:", saved1.absolutePath);

                const uploadedFirst = await comfyUIClient.uploadImage(saved1.absolutePath, {
                    type: "input",
                    overwrite: true,
                });
                const lastReq = imgAdapter.prepare({
                    modelId: imageProfile.id,
                    checkpointName: imageCheckpoint,
                    positivePrompt: scenePrompts.lastFramePrompt,
                    negativePrompt: scenePrompts.negativePrompt,
                    width: imageWidth,
                    height: imageHeight,
                    seed: 777002,
                    steps: imageProfile.defaultSteps,
                    cfgScale: imageProfile.defaultCfgScale,
                    referenceImageFilename: uploadedFirst.name,
                    denoiseStrength: 0.62,
                });
                const q2 = await comfyUIClient.queuePrompt(lastReq.request);
                const h2 = await comfyUIClient.waitForCompletion(q2.prompt_id, waitOptions);
                const out2 = resolveImageOutput(h2, q2.prompt_id);
                const saved2 = await imageStorage.saveFromComfyUI({
                    projectId: "pipeline-smoke",
                    shotNumber: 1,
                    generationId: `${runId}-last`,
                    frameType: "last",
                    output: out2,
                });
                console.log("  Saved Last Frame: ", saved2.absolutePath);

                return { firstPath: saved1.absolutePath, lastPath: saved2.absolutePath };
            },
            { unloadAfter: true },
        );

        // ------------------------------------------------------------------
        // STAGE 2: Video Generation (LTX-Video) -> Unload & Verify
        // ------------------------------------------------------------------
        console.log(`\n[Stage 2/3] Generating Video (${videoMode}) using generated frames...`);
        const videoOutPath = path.join(outDir, `video-${runId}.mp4`);
        await modelLifecycleManager.runExclusive(
            "ltxv",
            `${runId}-ltxv`,
            async () => {
                const upFirst = await comfyUIClient.uploadImage(firstPath, {
                    type: "input",
                    overwrite: true,
                });
                const prepared =
                    videoMode === "fflf"
                        ? videoWorkflowRegistry.get("fflf").prepare({
                              mode: "fflf",
                              prompt: videoMotionPrompt,
                              firstFrame: { filename: upFirst.name, type: "input" },
                              targetLastFrame: {
                                  filename: (
                                      await comfyUIClient.uploadImage(lastPath, {
                                          type: "input",
                                          overwrite: true,
                                      })
                                  ).name,
                                  type: "input",
                              },
                              width: videoWidth,
                              height: videoHeight,
                              fps: videoFps,
                              durationSeconds: videoDuration,
                              seed: 888001,
                          })
                        : videoWorkflowRegistry.get("i2v").prepare({
                              mode: "i2v",
                              prompt: videoMotionPrompt,
                              firstFrame: { filename: upFirst.name, type: "input" },
                              width: videoWidth,
                              height: videoHeight,
                              fps: videoFps,
                              durationSeconds: videoDuration,
                              seed: 888001,
                          });

                const qVid = await comfyUIClient.queuePrompt(prepared.request);
                const hVid = await comfyUIClient.waitForCompletion(qVid.prompt_id, { timeoutMs: 30 * 60 * 1000 });
                const vidMeta = resolveVideoOutput(hVid, qVid.prompt_id);
                const buf = await comfyUIClient.getView({
                    filename: vidMeta.filename,
                    subfolder: vidMeta.subfolder,
                    type: vidMeta.type,
                });
                await fs.promises.writeFile(videoOutPath, buf);
                console.log("  Saved Video:", videoOutPath);
            },
            { unloadAfter: true },
        );

        // ------------------------------------------------------------------
        // STAGE 3: Sequential Audio Generation + Mix + Mux
        // ------------------------------------------------------------------
        console.log("\n[Stage 3/3] Running Audio Stage...");
        const [mmStatus, koStatus] = await Promise.all([
            mmaudioAdapter.getAvailability(),
            kokoroAdapter.getAvailability(),
        ]);

        const audioTracks: Array<{
            audioType: "ambience" | "sfx" | "dialogue";
            filePath: string;
            volume: number;
        }> = [];

        if (mmStatus.available) {
            const amb = await modelLifecycleManager.runExclusive(
                "mmaudio",
                `${runId}-amb`,
                () =>
                    mmaudioAdapter.generate({
                        generationId: `${runId}-amb`,
                        projectId: "pipeline-smoke",
                        shotId: "smoke-test",
                        shotNumber: 1,
                        audioType: "ambience",
                        prompt: ambiencePrompt,
                        durationSeconds: videoDuration,
                        outputPath: path.join(outDir, "ambience.wav"),
                        videoPath: videoOutPath,
                    }),
                { unloadAfter: true },
            );
            audioTracks.push({ audioType: "ambience", filePath: amb.outputPath, volume: 0.65 });

            const sfx = await modelLifecycleManager.runExclusive(
                "mmaudio",
                `${runId}-sfx`,
                () =>
                    mmaudioAdapter.generate({
                        generationId: `${runId}-sfx`,
                        projectId: "pipeline-smoke",
                        shotId: "smoke-test",
                        shotNumber: 1,
                        audioType: "sfx",
                        prompt: sfxPrompt,
                        durationSeconds: videoDuration,
                        outputPath: path.join(outDir, "sfx.wav"),
                        videoPath: videoOutPath,
                    }),
                { unloadAfter: true },
            );
            audioTracks.push({ audioType: "sfx", filePath: sfx.outputPath, volume: 0.8 });
        } else {
            console.warn("  [SKIP] MMAudio:", mmStatus.reason);
        }

        const dialogueVoice = process.env.PIPELINE_DIALOGUE_VOICE ?? "af_heart";
        const subtitleMode = (process.env.PIPELINE_SUBTITLE_MODE ?? "soft") as SubtitleMode;
        let dialogueDurationMs = videoDuration * 1000;

        if (koStatus.available) {
            const dlg = await modelLifecycleManager.runExclusive(
                "kokoro",
                `${runId}-dlg`,
                () =>
                    kokoroAdapter.generate({
                        generationId: `${runId}-dlg`,
                        projectId: "pipeline-smoke",
                        shotId: "smoke-test",
                        shotNumber: 1,
                        audioType: "dialogue",
                        prompt: dialogueText,
                        voice: dialogueVoice,
                        durationSeconds: videoDuration,
                        outputPath: path.join(outDir, "dialogue.wav"),
                    }),
                { unloadAfter: true },
            );
            dialogueDurationMs = dlg.durationMs ?? dialogueDurationMs;
            audioTracks.push({ audioType: "dialogue", filePath: dlg.outputPath, volume: 1.0 });
        } else {
            console.warn("  [SKIP] Kokoro:", koStatus.reason);
        }

        if (audioTracks.length > 0) {
            let srtPath: string | undefined;
            if (subtitleMode !== "none" && dialogueText.trim()) {
                const subs = await subtitleService.generateSubtitles({
                    text: dialogueText,
                    durationMs: Math.min(dialogueDurationMs, videoDuration * 1000),
                    outputDir: outDir,
                    baseName: `subtitles-${runId}`,
                });
                srtPath = subs.srtPath;
                console.log("  Saved Subtitles:", subs.srtPath);
            }

            const mixed = await audioMixerService.mixTracks({
                tracks: audioTracks,
                targetDurationSeconds: videoDuration,
                masterVolume: 1.0,
                outputPath: path.join(outDir, "mix.wav"),
                normalize: true,
            });
            const muxed = await audioMixerService.muxWithVideo({
                videoPath: videoOutPath,
                audioPath: mixed.outputPath,
                outputPath: path.join(outDir, `final-with-audio-${runId}.mp4`),
                subtitlePath: srtPath,
                subtitleMode,
                subtitleLanguage: dialogueVoice.startsWith("h") ? "hin" : "eng",
            });
            console.log("  Saved Final Video with Audio:", muxed.outputPath);
        } else {
            console.log("  No AI audio tracks enabled yet; silent video preserved at:", videoOutPath);
        }

        console.log("\n========== FULL PIPELINE SMOKE TEST COMPLETED ==========");
    } catch (error) {
        console.error("\n========== FULL PIPELINE SMOKE TEST FAILED ==========");
        console.error(error instanceof Error ? error.stack ?? error.message : String(error));
        process.exitCode = 1;
    }
}

await main();

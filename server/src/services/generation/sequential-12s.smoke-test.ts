import "dotenv/config";
import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";

import { imageConfig, type ImageModelFamily } from "../../config/image.js";
import { wanConfig } from "../../config/wan.js";
import { comfyUIClient } from "../comfyui/comfyui.instance.js";
import { resolveVideoOutput } from "../comfyui/comfyui.output.js";
import {
    discoverWanCapabilities,
    videoWorkflowRegistry,
    Wan22TI2V5BAdapter,
    type WanCustomLoraSpec,
} from "../comfyui/workflows/index.js";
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

const execFileAsync = promisify(execFile);

const imageModelId = (process.env.PIPELINE_IMAGE_MODEL ?? "sdxl") as ImageModelFamily;
const imageProfile =
    imageConfig.models.find((m) => m.id === imageModelId) ?? imageConfig.models[0]!;
const imageCheckpoint =
    process.env.PIPELINE_IMAGE_CHECKPOINT ?? imageProfile.configuredCheckpoint;

const videoEngine = (process.env.PIPELINE_VIDEO_ENGINE ?? "wan22") as "ltxv" | "wan22";
const imageWidth = Number(process.env.PIPELINE_IMAGE_WIDTH ?? 1024);
const imageHeight = Number(process.env.PIPELINE_IMAGE_HEIGHT ?? 576);
const videoWidth = Number(
    process.env.PIPELINE_VIDEO_WIDTH ?? (videoEngine === "wan22" ? 832 : 640),
);
const videoHeight = Number(
    process.env.PIPELINE_VIDEO_HEIGHT ?? (videoEngine === "wan22" ? 480 : 384),
);
const videoFps = Number(process.env.PIPELINE_VIDEO_FPS ?? 24);
const partDuration = 3; // 4 parts x 3s = 12s
const totalDuration = partDuration * 4;
const wanLora1 =
    process.env.PIPELINE_WAN_LORA_1 ??
    (videoEngine === "wan22" ? "HSToric_color_Wan22_5b_LoRA.safetensors" : "");
const wanLora1Strength = Number(process.env.PIPELINE_WAN_LORA_1_STRENGTH ?? 0.8);
const wanLora2 = process.env.PIPELINE_WAN_LORA_2 ?? "";
const wanLora2Strength = Number(process.env.PIPELINE_WAN_LORA_2_STRENGTH ?? 0.8);
const dialogueVoice = process.env.PIPELINE_DIALOGUE_VOICE ?? "af_heart";
const subtitleMode = (process.env.PIPELINE_SUBTITLE_MODE ?? "soft") as SubtitleMode;

const PART_VIDEO_PROMPTS = [
    "Slow cinematic push-in along a wet cobblestone cliff path toward a stone lighthouse in a coastal storm at dusk. A lighthouse keeper in a yellow rain slicker holds a glowing brass lantern near the iron railing as wind whips rain across the frame and white waves crash below.",
    "Continuous smooth tracking shot following the lighthouse keeper in the yellow rain slicker walking steadily forward along the wet cobblestone path toward the lighthouse tower, lantern swaying gently, sea spray and rain blowing sideways.",
    "Continuous tracking shot as the lighthouse keeper in the yellow rain slicker reaches the heavy weathered wooden lighthouse door, raises one hand to push the door open while warm golden light spills onto the wet stone threshold.",
    "Continuous tracking shot as the lighthouse keeper in the yellow rain slicker steps inside the warm stone lighthouse entryway, turning slightly as the heavy door begins to close behind against the howling storm outside.",
];

const DIALOGUE_TEXT =
    process.env.PIPELINE_DIALOGUE_TEXT ??
    (dialogueVoice.startsWith("h")
        ? "तूफ़ान तेज़ हो रहा है। लालटेन संभाले रखो, हमें अभी लाइटहाउस के अंदर पहुँचना होगा।"
        : "The storm is rising fast. Keep the lantern steady—we have to reach the lighthouse door before the next wave breaks.");

async function extractLastFrame(videoPath: string, outputPngPath: string): Promise<void> {
    await execFileAsync("ffmpeg", [
        "-y",
        "-sseof",
        "-0.08",
        "-i",
        videoPath,
        "-update",
        "1",
        "-q:v",
        "2",
        outputPngPath,
    ]);
}

async function concatVideos(partPaths: string[], outputPath: string): Promise<void> {
    const listPath = `${outputPath}.concat.txt`;
    const listBody = partPaths
        .map((p) => `file '${p.replace(/'/g, "'\\''")}'`)
        .join("\n");
    await fs.promises.writeFile(listPath, listBody, "utf8");
    await execFileAsync("ffmpeg", [
        "-y",
        "-f",
        "concat",
        "-safe",
        "0",
        "-i",
        listPath,
        "-c",
        "copy",
        outputPath,
    ]);
    await fs.promises.rm(listPath, { force: true }).catch(() => {});
}

async function main() {
    const runId = String(Date.now());
    const storageRoot = path.resolve(process.cwd(), "storage/smoke-test-12s");
    const outDir = path.join(storageRoot, runId);
    await fs.promises.mkdir(outDir, { recursive: true });

    console.log("========== 12-SECOND (4 x 3s) SEQUENTIAL CONSISTENCY SMOKE TEST ==========");
    console.log(`Output folder: ${outDir}`);
    console.log(`Image: ${imageProfile.id} (${imageCheckpoint}) @ ${imageWidth}x${imageHeight}`);
    console.log(
        `Video: ${videoEngine === "wan22" ? `wan2.2-ti2v-5b (${wanConfig.ggufModelName})` : "ltxv-2b-0.9.8-distilled"} (4 x ${partDuration}s = ${totalDuration}s) @ ${videoWidth}x${videoHeight}, ${videoFps}fps`,
    );
    if (videoEngine === "wan22") {
        console.log(`Wan LoRAs: ${[wanLora1, wanLora2].filter(Boolean).join(", ") || "none"}`);
    }
    console.log(`Dialogue voice: ${dialogueVoice} | Subtitle mode: ${subtitleMode}`);

    await modelLifecycleManager.assertComfyUIGpuReady();

    // STAGE 1: Generate opening frame with SDXL
    const framePrompts = buildContinuityFramePrompts({
        sceneDescription:
            "A weathered stone lighthouse overlooking a stormy dark ocean at dusk with crashing white waves below, photorealistic 35mm cinema still",
        characterAppearance: "a lone lighthouse keeper",
        clothing: "a heavy yellow rain slicker and dark boots",
        environment: "wet cobblestone cliff path, iron railing, glowing warm lantern on the lighthouse tower",
        weather: "heavy sea spray, wind-blown rain, swirling mist",
        lighting: "cool twilight storm clouds contrasted with warm golden lighthouse beam",
        cameraPerspective: "wide low-angle cinematic shot, full frame edge to edge",
        artDirection: "photorealistic 35mm live-action film still, natural film grain, sharp focus",
        colorGrading: "deep teal storm blues and warm amber lantern highlights",
        firstStateAction: "standing near the cliff railing holding a lit brass storm lantern, facing toward the lighthouse",
    });

    const imgAdapter = getImageWorkflowAdapter(imageProfile.id);
    const imgStorage = new ImageStorageService(comfyUIClient, storageRoot);
    const firstImgPrep = imgAdapter.prepare({
        modelId: imageProfile.id,
        checkpointName: imageCheckpoint,
        positivePrompt: framePrompts.firstFramePrompt,
        negativePrompt: framePrompts.negativePrompt,
        width: imageWidth,
        height: imageHeight,
        seed: 910001,
        steps: imageProfile.defaultSteps,
        cfgScale: imageProfile.defaultCfgScale,
    });

    console.log("\n[Stage 1/4] Generating opening keyframe (SDXL)...");
    const openingFramePath = await modelLifecycleManager.runExclusive(
        imageProfile.id,
        `${runId}-img`,
        async () => {
            const q1 = await comfyUIClient.queuePrompt(firstImgPrep.request);
            const h1 = await comfyUIClient.waitForCompletion(q1.prompt_id, { timeoutMs: 20 * 60 * 1000 });
            const out1 = resolveImageOutput(h1, q1.prompt_id);
            const saved = await imgStorage.saveFromComfyUI({
                projectId: "seq-12s",
                shotNumber: 1,
                generationId: `${runId}-open`,
                frameType: "first",
                output: out1,
            });
            console.log("  Saved opening frame:", saved.absolutePath);
            return saved.absolutePath;
        },
        { unloadAfter: true },
    );

    // STAGE 2: Generate 4 sequential 3s video parts using I2V continuity (last frame -> next first frame)
    console.log(
        `\n[Stage 2/4] Generating 4 sequential 3s video parts (${videoEngine === "wan22" ? "Wan 2.2 TI2V-5B + LoRA" : "LTX-Video I2V"})...`,
    );
    const partPaths: string[] = [];
    let currentFramePath = openingFramePath;

    const wanAdapter = videoEngine === "wan22" ? new Wan22TI2V5BAdapter() : null;
    const wanCaps = videoEngine === "wan22" ? await discoverWanCapabilities(comfyUIClient) : null;
    const wanCustomLoras: WanCustomLoraSpec[] = [];
    if (wanLora1) {
        wanCustomLoras.push({ enabled: true, loraName: wanLora1, strength: wanLora1Strength });
    }
    if (wanLora2) {
        wanCustomLoras.push({ enabled: true, loraName: wanLora2, strength: wanLora2Strength });
    }

    await modelLifecycleManager.runExclusive(
        "ltxv",
        `${runId}-${videoEngine}-seq`,
        async () => {
            for (let i = 0; i < 4; i += 1) {
                const partNum = i + 1;
                console.log(`  -> Part ${partNum}/4 using guide frame: ${path.basename(currentFramePath)}`);
                const uploaded = await comfyUIClient.uploadImage(currentFramePath, {
                    type: "input",
                    overwrite: true,
                });
                const prepared =
                    videoEngine === "wan22" && wanAdapter
                        ? wanAdapter.prepare(
                              {
                                  mode: "i2v",
                                  prompt: PART_VIDEO_PROMPTS[i]!,
                                  startImageFilename: uploaded.name,
                                  loaderType: "gguf",
                                  diffusionModelName: wanConfig.ggufModelName,
                                  textEncoderName: wanConfig.textEncoderName,
                                  vaeName: wanConfig.vaeName,
                                  width: videoWidth,
                                  height: videoHeight,
                                  frames: partDuration * videoFps + 1, // 4n+1 = 73 frames
                                  fps: videoFps,
                                  steps: wanConfig.defaultSteps,
                                  cfg: wanConfig.defaultCfg,
                                  samplerName: wanConfig.defaultSampler,
                                  scheduler: wanConfig.defaultScheduler,
                                  shift: wanConfig.defaultShift,
                                  seed: 920001 + i,
                                  customLoras: wanCustomLoras,
                              },
                              wanCaps?.installedLoras,
                          )
                        : videoWorkflowRegistry.get("i2v").prepare({
                              mode: "i2v",
                              prompt: PART_VIDEO_PROMPTS[i]!,
                              firstFrame: { filename: uploaded.name, type: "input" },
                              width: videoWidth,
                              height: videoHeight,
                              fps: videoFps,
                              durationSeconds: partDuration,
                              seed: 920001 + i,
                          });
                const q = await comfyUIClient.queuePrompt(prepared.request);
                const h = await comfyUIClient.waitForCompletion(q.prompt_id, { timeoutMs: 20 * 60 * 1000 });
                const vidMeta = resolveVideoOutput(h, q.prompt_id);
                const buf = await comfyUIClient.getView({
                    filename: vidMeta.filename,
                    subfolder: vidMeta.subfolder,
                    type: vidMeta.type,
                });
                const partPath = path.join(outDir, `part-${partNum}.mp4`);
                await fs.promises.writeFile(partPath, buf);
                partPaths.push(partPath);
                console.log(`  Saved Part ${partNum}:`, partPath);

                if (i < 3) {
                    const nextFrame = path.join(outDir, `handoff-${partNum}-to-${partNum + 1}.png`);
                    await extractLastFrame(partPath, nextFrame);
                    currentFramePath = nextFrame;
                }
            }
        },
        { unloadAfter: true },
    );

    const concatPath = path.join(outDir, `concat-12s-silent.mp4`);
    await concatVideos(partPaths, concatPath);
    console.log("  Concatenated 12s silent video:", concatPath);

    // STAGE 3: Sequential Audio (MMAudio Ambience & SFX -> Unload -> Kokoro Dialogue -> Unload)
    console.log("\n[Stage 3/4] Generating Ambience, SFX (MMAudio) & Dialogue (Kokoro)...");
    const [mmStatus, koStatus] = await Promise.all([
        mmaudioAdapter.getAvailability(),
        kokoroAdapter.getAvailability(),
    ]);

    const tracks: Array<{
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
                    projectId: "seq-12s",
                    shotId: "seq-12s",
                    shotNumber: 1,
                    audioType: "ambience",
                    prompt: "Roaring coastal storm wind, crashing ocean waves against dark stone cliffs, steady heavy rain",
                    durationSeconds: totalDuration,
                    outputPath: path.join(outDir, "ambience.wav"),
                    videoPath: concatPath,
                }),
            { unloadAfter: true },
        );
        tracks.push({ audioType: "ambience", filePath: amb.outputPath, volume: 0.55 });

        const sfx = await modelLifecycleManager.runExclusive(
            "mmaudio",
            `${runId}-sfx`,
            () =>
                mmaudioAdapter.generate({
                    generationId: `${runId}-sfx`,
                    projectId: "seq-12s",
                    shotId: "seq-12s",
                    shotNumber: 1,
                    audioType: "sfx",
                    prompt: "Heavy wet boots walking on stone cobblestones, brass storm lantern creaking, heavy wooden door opening",
                    durationSeconds: totalDuration,
                    outputPath: path.join(outDir, "sfx.wav"),
                    videoPath: concatPath,
                }),
            { unloadAfter: true },
        );
        tracks.push({ audioType: "sfx", filePath: sfx.outputPath, volume: 0.75 });
    } else {
        console.warn("  [SKIP] MMAudio:", mmStatus.reason);
    }

    let dialogueDurationMs = totalDuration * 1000;
    if (koStatus.available) {
        const dlg = await modelLifecycleManager.runExclusive(
            "kokoro",
            `${runId}-dlg`,
            () =>
                kokoroAdapter.generate({
                    generationId: `${runId}-dlg`,
                    projectId: "seq-12s",
                    shotId: "seq-12s",
                    shotNumber: 1,
                    audioType: "dialogue",
                    prompt: DIALOGUE_TEXT,
                    voice: dialogueVoice,
                    durationSeconds: totalDuration,
                    outputPath: path.join(outDir, "dialogue.wav"),
                }),
            { unloadAfter: true },
        );
        dialogueDurationMs = dlg.durationMs ?? dialogueDurationMs;
        tracks.push({ audioType: "dialogue", filePath: dlg.outputPath, volume: 1.0 });
    } else {
        console.warn("  [SKIP] Kokoro:", koStatus.reason);
    }

    // STAGE 4: Subtitles + Audio Mix + Video Mux
    console.log("\n[Stage 4/4] Mixing Audio, Generating Subtitles & Muxing Final 12s Video...");
    let srtPath: string | undefined;
    if (subtitleMode !== "none" && DIALOGUE_TEXT.trim()) {
        const subs = await subtitleService.generateSubtitles({
            text: DIALOGUE_TEXT,
            durationMs: Math.min(dialogueDurationMs, totalDuration * 1000),
            outputDir: outDir,
            baseName: "subtitles-12s",
        });
        srtPath = subs.srtPath;
        console.log("  Saved Subtitles:", subs.srtPath);
    }

    const mixed = await audioMixerService.mixTracks({
        tracks,
        targetDurationSeconds: totalDuration,
        masterVolume: 1.0,
        outputPath: path.join(outDir, "mix-12s.wav"),
        normalize: true,
    });

    const finalPath = path.join(outDir, "final-12s-with-audio.mp4");
    const muxed = await audioMixerService.muxWithVideo({
        videoPath: concatPath,
        audioPath: mixed.outputPath,
        outputPath: finalPath,
        subtitlePath: srtPath,
        subtitleMode,
        subtitleLanguage: dialogueVoice.startsWith("h") ? "hin" : "eng",
    });

    console.log("\n========== 12-SECOND SEQUENTIAL TEST COMPLETED ==========");
    console.log("Final 12s Video:", muxed.outputPath);
    console.log("Duration (ms):", muxed.durationMs);
}

await main();

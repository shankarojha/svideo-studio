import path from "node:path";

import { imageConfig, type ImageModelFamily } from "../../config/image.js";
import { comfyUIClient } from "../comfyui/comfyui.instance.js";
import { modelLifecycleManager } from "../audio/index.js";
import { buildContinuityFramePrompts } from "./image-prompt.service.js";
import { ImageStorageService } from "./image-storage.service.js";
import {
    getImageWorkflowAdapter,
    resolveImageOutput,
} from "./image-workflow.adapter.js";

const dryRun = process.argv.includes("--dry-run");

const requestedModel = (process.env.IMAGE_SMOKE_MODEL ?? "sdxl") as ImageModelFamily;
const profile = imageConfig.models.find((m) => m.id === requestedModel) ?? imageConfig.models[0]!;
const checkpointName = process.env.IMAGE_SMOKE_CHECKPOINT ?? profile.configuredCheckpoint;

const width = Number(process.env.IMAGE_SMOKE_WIDTH ?? (profile.id === "sd15" ? 512 : 768));
const height = Number(process.env.IMAGE_SMOKE_HEIGHT ?? (profile.id === "sd15" ? 768 : 1024));
const steps = Number(process.env.IMAGE_SMOKE_STEPS ?? profile.defaultSteps);
const cfgScale = Number(process.env.IMAGE_SMOKE_CFG ?? profile.defaultCfgScale);
const seed = Number(process.env.IMAGE_SMOKE_SEED ?? 424242);

const storage = new ImageStorageService(
    comfyUIClient,
    path.resolve(process.cwd(), "storage"),
);

async function fetchCheckpoints(): Promise<string[]> {
    const info = await comfyUIClient.getObjectInfo("CheckpointLoaderSimple");
    const node = info.CheckpointLoaderSimple as
        | { input?: { required?: { ckpt_name?: unknown[] } } }
        | undefined;
    const raw = node?.input?.required?.ckpt_name?.[0];
    return Array.isArray(raw) ? raw.map(String) : [];
}

async function main(): Promise<void> {
    console.log("========== IMAGE GENERATION SMOKE TEST ==========");
    console.log(`Model family: ${profile.id} (${profile.label})`);
    console.log(`Checkpoint:   ${checkpointName}`);
    console.log(`Dimensions:   ${width}x${height}, steps=${steps}, cfg=${cfgScale}, seed=${seed}`);

    const prompts = buildContinuityFramePrompts({
        sceneDescription:
            "A wet asphalt mountain road winding through a misty pine forest at Dow Hill, Kurseong",
        characterAppearance: "a lone female traveler in silhouette",
        clothing: "a dark wool trench coat and boots",
        environment: "moss-covered embankments, tall Himalayan pine trees, wet reflective asphalt",
        lighting: "soft overcast diffused daylight",
        weather: "thick drifting morning mist",
        cameraPerspective: "eye-level medium wide cinematic shot",
        artDirection: "photorealistic, atmospheric folk drama, 35mm film grain",
        colorGrading: "muted slate greens and cool desaturated shadows",
        firstStateAction: "standing still in the center of the misty road facing away toward the fog",
        lastStateOutcome: "twenty paces farther down the road, turning slightly toward the right treeline",
    });

    console.log("\nDerived First Frame Prompt:\n ", prompts.firstFramePrompt);
    console.log("\nDerived Last Frame Prompt:\n ", prompts.lastFramePrompt);

    const adapter = getImageWorkflowAdapter(profile.id);
    const firstWorkflow = adapter.prepare({
        modelId: profile.id,
        checkpointName,
        positivePrompt: prompts.firstFramePrompt,
        negativePrompt: prompts.negativePrompt,
        width,
        height,
        seed,
        steps,
        cfgScale,
    });

    const lastWorkflowPreview = adapter.prepare({
        modelId: profile.id,
        checkpointName,
        positivePrompt: prompts.lastFramePrompt,
        negativePrompt: prompts.negativePrompt,
        width,
        height,
        seed: seed + 1,
        steps,
        cfgScale,
        referenceImageFilename: "first-frame-preview.png",
        denoiseStrength: 0.62,
    });

    console.log(`\nPrepared workflows: first=${firstWorkflow.workflowFile}, last=${lastWorkflowPreview.workflowFile}`);

    if (dryRun) {
        console.log("Dry run requested (--dry-run). Skipping ComfyUI execution.");
        return;
    }

    let executedOnComfy = false;
    const runId = String(Date.now());
    const startedAt = Date.now();

    try {
        const memBefore = await modelLifecycleManager.assertComfyUIGpuReady();
        console.log(
            `\nGPU Ready: ${memBefore.gpuName} | VRAM free: ${memBefore.vramFreeMb}/${memBefore.vramTotalMb} MB | RAM free: ${memBefore.systemRamFreeMb}/${memBefore.systemRamTotalMb} MB`,
        );

        const installed = await fetchCheckpoints();
        if (!installed.includes(checkpointName)) {
            throw new Error(
                `Checkpoint "${checkpointName}" is not installed in ComfyUI. ` +
                `Available checkpoints: [${installed.join(", ") || "none"}]. ` +
                `Place an SDXL/SD1.5 checkpoint in /home/shank/ComfyUI-Shared/models/checkpoints/ or set IMAGE_SMOKE_CHECKPOINT.`,
            );
        }

        // 1. Generate First Frame (txt2img)
        console.log("\n[1/2] Queueing First Frame generation...");
        const firstQueue = await comfyUIClient.queuePrompt(firstWorkflow.request);
        executedOnComfy = true;
        console.log("First Frame Prompt ID:", firstQueue.prompt_id);

        const firstHistory = await comfyUIClient.waitForCompletion(firstQueue.prompt_id);
        const firstOutput = resolveImageOutput(firstHistory, firstQueue.prompt_id);
        const savedFirst = await storage.saveFromComfyUI({
            projectId: "smoke-test",
            shotNumber: 1,
            generationId: `${runId}-first`,
            frameType: "first",
            output: firstOutput,
        });
        console.log("Saved First Frame:", savedFirst.absolutePath);

        // 2. Upload First Frame & Generate Last Frame (img2img conditioned)
        console.log("\n[2/2] Uploading First Frame & queueing conditioned Last Frame...");
        const uploadedFirst = await comfyUIClient.uploadImage(savedFirst.absolutePath, {
            type: "input",
            overwrite: true,
        });

        const lastWorkflow = adapter.prepare({
            modelId: profile.id,
            checkpointName,
            positivePrompt: prompts.lastFramePrompt,
            negativePrompt: prompts.negativePrompt,
            width,
            height,
            seed: seed + 1,
            steps,
            cfgScale,
            referenceImageFilename: uploadedFirst.name,
            denoiseStrength: 0.62,
        });

        const lastQueue = await comfyUIClient.queuePrompt(lastWorkflow.request);
        console.log("Last Frame Prompt ID:", lastQueue.prompt_id);

        const lastHistory = await comfyUIClient.waitForCompletion(lastQueue.prompt_id);
        const lastOutput = resolveImageOutput(lastHistory, lastQueue.prompt_id);
        const savedLast = await storage.saveFromComfyUI({
            projectId: "smoke-test",
            shotNumber: 1,
            generationId: `${runId}-last`,
            frameType: "last",
            output: lastOutput,
        });
        console.log("Saved Last Frame:", savedLast.absolutePath);

        const elapsedSec = ((Date.now() - startedAt) / 1000).toFixed(2);
        console.log(`\n========== IMAGE SMOKE TEST COMPLETED (${elapsedSec}s) ==========`);
    } catch (error) {
        console.error("\n========== IMAGE SMOKE TEST FAILED ==========");
        console.error(error instanceof Error ? error.stack ?? error.message : String(error));
        process.exitCode = 1;
    } finally {
        if (executedOnComfy) {
            console.log("\nReleasing ComfyUI image model memory & verifying cleanup...");
            await modelLifecycleManager.freeAndVerifyComfyUI();
            const memAfter = await modelLifecycleManager.captureMemorySnapshot();
            console.log(
                `Post-cleanup VRAM free: ${memAfter.vramFreeMb}/${memAfter.vramTotalMb} MB | RAM free: ${memAfter.systemRamFreeMb}/${memAfter.systemRamTotalMb} MB`,
            );
        }
    }
}

await main();

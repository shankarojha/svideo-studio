import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";

import { wanConfig } from "../../config/wan.js";
import { comfyUIClient } from "./comfyui.instance.js";
import { resolveVideoOutput } from "./comfyui.output.js";
import {
    discoverWanCapabilities,
    Wan22TI2V5BAdapter,
} from "./workflows/wan22-ti2v-5b.adapter.js";

const execFileAsync = promisify(execFile);

const dryRun = process.argv.includes("--dry-run");
const skipBase = process.env.WAN_SMOKE_SKIP_BASE === "true";
const onlySingleLora = process.env.WAN_SMOKE_ONLY_B === "true";
const seed = Number(process.env.WAN_SMOKE_SEED ?? 424242);
const lora1 = process.env.WAN_SMOKE_LORA_1 ?? "";
const lora2 = process.env.WAN_SMOKE_LORA_2 ?? "";
const loraStrength = Number(process.env.WAN_SMOKE_LORA_STRENGTH ?? 0.8);

const DOW_HILL_PROMPT =
    "A cinematic folk-horror scene in the forests of Dow Hill, Kurseong, India. " +
    "Dense mist moves slowly between tall dark pine trees. " +
    "An old abandoned railway track disappears into the fog. " +
    "A distant human silhouette stands motionless between the trees. " +
    "Slow cinematic camera push forward, realistic atmospheric lighting, " +
    "natural forest movement, unsettling quiet atmosphere, photorealistic.";

const outDir = path.resolve(process.cwd(), "storage", "smoke-test-wan22");

async function readMemoryStats() {
    let vramTotalMb: number | null = null;
    let vramFreeMb: number | null = null;
    let gpuName: string | null = null;

    try {
        const stats = await comfyUIClient.getSystemStats();
        const dev = stats.devices?.[0];
        if (dev) {
            gpuName = typeof dev.name === "string" ? dev.name : null;
            vramTotalMb = typeof dev.vram_total === "number" ? Math.round(dev.vram_total / (1024 * 1024)) : null;
            vramFreeMb = typeof dev.vram_free === "number" ? Math.round(dev.vram_free / (1024 * 1024)) : null;
        }
    } catch {
        // Ignore if unreachable.
    }

    const ramTotalMb = Math.round(os.totalmem() / (1024 * 1024));
    const ramFreeMb = Math.round(os.freemem() / (1024 * 1024));

    let swapUsedMb: number | null = null;
    try {
        const meminfo = await fs.promises.readFile("/proc/meminfo", "utf8");
        const totalMatch = meminfo.match(/SwapTotal:\s+(\d+)\s+kB/);
        const freeMatch = meminfo.match(/SwapFree:\s+(\d+)\s+kB/);
        if (totalMatch && freeMatch) {
            swapUsedMb = Math.round((Number(totalMatch[1]) - Number(freeMatch[1])) / 1024);
        }
    } catch {
        // Ignore on non-Linux.
    }

    return { gpuName, vramTotalMb, vramFreeMb, ramTotalMb, ramFreeMb, swapUsedMb };
}

async function verifyVideoPlayback(videoPath: string) {
    try {
        const { stdout } = await execFileAsync("ffprobe", [
            "-v",
            "error",
            "-select_streams",
            "v:0",
            "-show_entries",
            "stream=codec_name,width,height,r_frame_rate,nb_frames,duration",
            "-of",
            "json",
            videoPath,
        ]);
        return JSON.parse(stdout);
    } catch (err) {
        return { error: err instanceof Error ? err.message : String(err) };
    }
}

async function runSingleTest(
    label: string,
    adapter: Wan22TI2V5BAdapter,
    customLoras: Array<{ enabled: boolean; loraName: string; strength: number }>,
    installedLoras: string[],
) {
    console.log(`\n========== ${label} ==========`);
    const prepared = adapter.prepare(
        {
            mode: "t2v",
            prompt: DOW_HILL_PROMPT,
            width: wanConfig.defaultWidth,
            height: wanConfig.defaultHeight,
            frames: wanConfig.defaultFrames,
            fps: wanConfig.defaultFps,
            steps: wanConfig.defaultSteps,
            cfg: wanConfig.defaultCfg,
            samplerName: wanConfig.defaultSampler,
            scheduler: wanConfig.defaultScheduler,
            shift: wanConfig.defaultShift,
            seed,
            customLoras,
        },
        installedLoras,
    );

    console.log("Applied LoRAs:", prepared.appliedLoras);
    const beforeMem = await readMemoryStats();
    console.log("Memory before:", beforeMem);

    const startedAt = Date.now();
    const queued = await comfyUIClient.queuePrompt(prepared.request);
    console.log("Queued Prompt ID:", queued.prompt_id);

    const history = await comfyUIClient.waitForCompletion(queued.prompt_id, {
        timeoutMs: 30 * 60 * 1000,
    });
    const elapsedSec = ((Date.now() - startedAt) / 1000).toFixed(2);
    const output = resolveVideoOutput(history, queued.prompt_id);
    const videoBuffer = await comfyUIClient.getView({
        filename: output.filename,
        subfolder: output.subfolder,
        type: output.type,
    });

    await fs.promises.mkdir(outDir, { recursive: true });
    const safeLabel = label.toLowerCase().replace(/[^a-z0-9]+/g, "-");
    const savedPath = path.join(outDir, `${safeLabel}-${Date.now()}.mp4`);
    await fs.promises.writeFile(savedPath, videoBuffer);

    const afterMem = await readMemoryStats();
    const probe = await verifyVideoPlayback(savedPath);

    console.log("Saved Video:", savedPath);
    console.log(`Elapsed: ${elapsedSec}s`);
    console.log("Memory after:", afterMem);
    console.log("ffprobe:", JSON.stringify(probe));
}

async function main(): Promise<void> {
    const adapter = new Wan22TI2V5BAdapter();
    console.log("========== WAN 2.2 TI2V-5B SMOKE TEST ==========");
    console.log("Conservative settings:", {
        loaderType: wanConfig.loaderType,
        model: wanConfig.loaderType === "gguf" ? wanConfig.ggufModelName : wanConfig.fp16ModelName,
        textEncoder: wanConfig.textEncoderName,
        vae: wanConfig.vaeName,
        resolution: `${wanConfig.defaultWidth}x${wanConfig.defaultHeight}`,
        frames: wanConfig.defaultFrames,
        fps: wanConfig.defaultFps,
        steps: wanConfig.defaultSteps,
        cfg: wanConfig.defaultCfg,
        sampler: wanConfig.defaultSampler,
        scheduler: wanConfig.defaultScheduler,
        shift: wanConfig.defaultShift,
        speedLoraEnabled: wanConfig.speedLoraEnabled,
    });

    if (dryRun) {
        const basePrep = adapter.prepare({
            mode: "t2v",
            prompt: DOW_HILL_PROMPT,
            width: wanConfig.defaultWidth,
            height: wanConfig.defaultHeight,
            frames: wanConfig.defaultFrames,
            fps: wanConfig.defaultFps,
            steps: wanConfig.defaultSteps,
            cfg: wanConfig.defaultCfg,
            samplerName: wanConfig.defaultSampler,
            scheduler: wanConfig.defaultScheduler,
            shift: wanConfig.defaultShift,
            seed,
        });
        const chainPrep = adapter.prepare({
            mode: "t2v",
            prompt: DOW_HILL_PROMPT,
            width: wanConfig.defaultWidth,
            height: wanConfig.defaultHeight,
            frames: wanConfig.defaultFrames,
            fps: wanConfig.defaultFps,
            steps: wanConfig.defaultSteps,
            cfg: wanConfig.defaultCfg,
            samplerName: wanConfig.defaultSampler,
            scheduler: wanConfig.defaultScheduler,
            shift: wanConfig.defaultShift,
            seed,
            customLoras: [
                { enabled: true, loraName: "example_wan_5b_lora_1.safetensors", strength: 0.8 },
                { enabled: true, loraName: "example_wan_5b_lora_2.safetensors", strength: 0.8 },
            ],
        });
        console.log("\nDry run prepared base nodes:", Object.keys(basePrep.workflow).length);
        console.log("Dry run prepared 2-LoRA chain:", chainPrep.appliedLoras);
        return;
    }

    const caps = await discoverWanCapabilities(comfyUIClient);
    console.log("\nDiscovered ComfyUI Wan Capabilities:", caps);

    if (!caps.comfyuiReachable) {
        console.error("\nBLOCKED: ComfyUI is not running at http://127.0.0.1:8188.");
        process.exitCode = 1;
        return;
    }

    if (caps.missingRequirements.length > 0) {
        console.error("\nBLOCKED: Missing required Wan 2.2 TI2V-5B components:");
        for (const item of caps.missingRequirements) {
            console.error(`  - ${item}`);
        }
        process.exitCode = 1;
        return;
    }

    try {
        // Test A: Base model (no LoRA)
        if (!skipBase) {
            await runSingleTest("Test A: Base Wan 2.2 TI2V-5B", adapter, [], caps.installedLoras);
            await comfyUIClient.freeMemory();
        } else {
            console.log("\n[Test A SKIPPED] WAN_SMOKE_SKIP_BASE=true");
        }

        // Test B: 1 Custom LoRA (if provided & compatible)
        if (lora1 && !process.env.WAN_SMOKE_ONLY_C) {
            await runSingleTest(
                "Test B: Wan 2.2 TI2V-5B + 1 Custom LoRA",
                adapter,
                [{ enabled: true, loraName: lora1, strength: loraStrength }],
                caps.installedLoras,
            );
            await comfyUIClient.freeMemory();
        } else if (!lora1) {
            console.log("\n[Test B SKIPPED] No Wan 2.2 TI2V-5B custom LoRA configured (WAN_SMOKE_LORA_1).");
        }

        // Test C: 2 Custom LoRAs chained sequentially
        if (lora1 && lora2 && !onlySingleLora) {
            await runSingleTest(
                "Test C: Wan 2.2 TI2V-5B + 2 Chained Custom LoRAs",
                adapter,
                [
                    { enabled: true, loraName: lora1, strength: loraStrength },
                    { enabled: true, loraName: lora2, strength: loraStrength },
                ],
                caps.installedLoras,
            );
            await comfyUIClient.freeMemory();
        } else if (!onlySingleLora) {
            console.log("[Test C SKIPPED] Need both WAN_SMOKE_LORA_1 and WAN_SMOKE_LORA_2 to test chaining.");
        }
    } finally {
        console.log("\nSending POST /free cleanup...");
        await comfyUIClient.freeMemory();
    }
}

await main();

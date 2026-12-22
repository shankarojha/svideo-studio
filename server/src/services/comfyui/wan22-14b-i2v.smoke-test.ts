import "dotenv/config";
import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";

import { wan14bConfig } from "../../config/wan14b.js";
import { modelLifecycleManager } from "../audio/index.js";
import { comfyUIClient } from "./comfyui.instance.js";
import { resolveVideoOutput } from "./comfyui.output.js";
import {
    discoverWan14BCapabilities,
    Wan2214BI2VAdapter,
} from "./workflows/wan22-14b-i2v.adapter.js";

const execFileAsync = promisify(execFile);

async function readMemoryStats() {
    const sys = await comfyUIClient.getSystemStats();
    const dev = sys.devices?.[0];
    const memInfo = await fs.promises.readFile("/proc/meminfo", "utf8");
    const getKb = (key: string) => {
        const m = memInfo.match(new RegExp(`^${key}:\\s+(\\d+)\\s+kB`, "m"));
        return m ? Number(m[1]) : 0;
    };
    const swapTotalKb = getKb("SwapTotal");
    const swapFreeKb = getKb("SwapFree");
    return {
        gpuName: dev?.name ?? null,
        vramTotalMb: typeof dev?.vram_total === "number" ? Math.round(dev.vram_total / (1024 * 1024)) : null,
        vramFreeMb: typeof dev?.vram_free === "number" ? Math.round(dev.vram_free / (1024 * 1024)) : null,
        ramTotalMb: Math.round(getKb("MemTotal") / 1024),
        ramFreeMb: Math.round(getKb("MemAvailable") / 1024),
        swapUsedMb: Math.round((swapTotalKb - swapFreeKb) / 1024),
    };
}

async function ensureSampleStartImage(outDir: string): Promise<string> {
    const custom = process.env.WAN14B_START_IMAGE;
    if (custom && fs.existsSync(custom)) {
        return custom;
    }
    // Reuse an existing generated frame if available, otherwise create a clean 832x480 test PNG
    const candidate = path.resolve(
        process.cwd(),
        "storage/smoke-test-12s/projects/seq-12s/shots/1/frames/first-1797945024413-open.png",
    );
    if (fs.existsSync(candidate)) {
        return candidate;
    }
    const fallbackPng = path.join(outDir, "sample-start-832x480.png");
    await execFileAsync("ffmpeg", [
        "-y",
        "-f",
        "lavfi",
        "-i",
        "testsrc=size=832x480:rate=1:duration=1",
        "-frames:v",
        "1",
        fallbackPng,
    ]);
    return fallbackPng;
}

async function runBenchmark(
    label: string,
    frames: number,
    mode: "i2v" | "fflf",
    startImageFilename: string,
    endImageFilename: string | undefined,
    outDir: string,
) {
    console.log(`\n========== ${label} (${frames} frames @ 832x480, 16fps, ${mode}) ==========`);
    const memBefore = await readMemoryStats();
    console.log("Memory before:", memBefore);

    const adapter = new Wan2214BI2VAdapter();
    const prepared = adapter.prepare({
        mode,
        prompt:
            "Slow cinematic push-in on a weathered stone lighthouse overlooking a stormy dark ocean at dusk. Wind whips sea spray and rain across the wet cobblestone path while warm lantern light glows.",
        startImageFilename,
        ...(endImageFilename ? { endImageFilename } : {}),
        width: 832,
        height: 480,
        frames,
        fps: 16,
        steps: wan14bConfig.defaultSteps,
        cfg: wan14bConfig.defaultCfg,
        samplerName: wan14bConfig.defaultSampler,
        scheduler: wan14bConfig.defaultScheduler,
        shift: wan14bConfig.defaultShift,
        seed: 551400 + frames,
    });

    const t0 = Date.now();
    const outPath = path.join(outDir, `wan14b-${mode}-${frames}f.mp4`);

    await modelLifecycleManager.runExclusive(
        "wan22_14b_i2v",
        `bench-${frames}f-${Date.now()}`,
        async () => {
            const q = await comfyUIClient.queuePrompt(prepared.request);
            console.log("Queued Prompt ID:", q.prompt_id);
            const history = await comfyUIClient.waitForCompletion(q.prompt_id, {
                timeoutMs: 30 * 60 * 1000,
            });
            const vid = resolveVideoOutput(history, q.prompt_id);
            const buf = await comfyUIClient.getView({
                filename: vid.filename,
                subfolder: vid.subfolder,
                type: vid.type,
            });
            await fs.promises.writeFile(outPath, buf);
        },
        { unloadAfter: true },
    );

    const elapsedSec = ((Date.now() - t0) / 1000).toFixed(2);
    const memAfter = await readMemoryStats();
    const { stdout: probe } = await execFileAsync("ffprobe", [
        "-v",
        "error",
        "-show_entries",
        "stream=codec_name,width,height,r_frame_rate,duration,nb_frames",
        "-of",
        "json",
        outPath,
    ]);

    console.log("Saved Video:", outPath);
    console.log("Elapsed:", `${elapsedSec}s`);
    console.log("Memory after (post /free):", memAfter);
    console.log("ffprobe:", probe.trim());
}

async function main() {
    const outDir = path.resolve(process.cwd(), "storage/smoke-test-wan14b");
    await fs.promises.mkdir(outDir, { recursive: true });

    console.log("========== WAN 2.2 14B I2V BENCHMARK & SMOKE TEST ==========");
    await modelLifecycleManager.assertComfyUIGpuReady();

    const caps = await discoverWan14BCapabilities(comfyUIClient);
    console.log("Capabilities:", caps);

    if (caps.missingRequirements.length > 0) {
        throw new Error(
            `Missing Wan 2.2 14B requirements: ${caps.missingRequirements.join("; ")}`,
        );
    }

    const startImgPath = await ensureSampleStartImage(outDir);
    const upStart = await comfyUIClient.uploadImage(startImgPath, {
        type: "input",
        overwrite: true,
    });

    // Benchmark 1: 17 frames @ 832x480, 16fps
    await runBenchmark(
        "Benchmark 1 (17 frames)",
        17,
        "i2v",
        upStart.name,
        undefined,
        outDir,
    );

    // Benchmark 2: 49 frames (~3s @ 16fps)
    if (process.env.WAN14B_SKIP_49 !== "true") {
        await runBenchmark(
            "Benchmark 2 (49 frames)",
            49,
            "i2v",
            upStart.name,
            undefined,
            outDir,
        );
    }

    // Optional FFLF test
    if (process.env.WAN14B_TEST_FFLF === "true") {
        await runBenchmark(
            "Benchmark 3 (FFLF 17 frames)",
            17,
            "fflf",
            upStart.name,
            upStart.name,
            outDir,
        );
    }

    console.log("\n========== WAN 2.2 14B BENCHMARK COMPLETED ==========");
}

await main();

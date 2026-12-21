import { ComfyUIClient } from "./comfyui.client.js";
import { resolveVideoOutput } from "./comfyui.output.js";
import { videoWorkflowRegistry } from "./workflows/index.js";
import type { I2VWorkflowInput } from "./workflows/workflow.types.js";

const client = new ComfyUIClient({
    baseUrl: "http://127.0.0.1:8188",
    pollIntervalMs: 2000,
    timeoutMs: 90 * 60 * 1000,
});

const input: I2VWorkflowInput = {
    mode: "i2v",
    prompt:
        "A cinematic slow push-in along a wet, mossy forest road covered in thick mist. " +
        "The small deer standing in the center of the asphalt road slowly lifts its head, " +
        "pauses, turns gracefully toward the right treeline, and walks steadily into the fog. " +
        "Subtle wind sways the overhanging pine branches and fog drifts gently across the road. " +
        "Natural overcast daylight, photorealistic, crisp textures, smooth steady camera motion.",
    firstFrame: {
        filename:
            "pixaroma_folders/Pictures_10c6ee03/dowhill_1_LF.png",
        type: "input",
    },
    width: 704,
    height: 960,
    fps: 24,
    durationSeconds: 5,
    seed: 987654321,
};

async function main(): Promise<void> {
    let generationStarted = false;

    try {
        console.log("========== I2V GENERATION SMOKE TEST ==========");
        console.log("Mode: I2V");
        console.log(`Resolution: ${input.width}x${input.height}`);
        console.log(`Duration: ${input.durationSeconds}s`);
        console.log(`FPS: ${input.fps}`);

        const adapter = videoWorkflowRegistry.get("i2v");
        const prepared = adapter.prepare(input);

        console.log("Submitting workflow to ComfyUI...");
        const submission = await client.queuePrompt(prepared.request);
        generationStarted = true;

        console.log("Prompt ID:", submission.prompt_id);
        console.log("Waiting for generation to finish...");

        const history = await client.waitForCompletion(
            submission.prompt_id,
        );

        const video = resolveVideoOutput(
            history,
            submission.prompt_id,
        );

        console.log("========== GENERATION COMPLETED ==========");
        console.log("Prompt ID:", submission.prompt_id);
        console.log("Video filename:", video.filename);
        console.log("Subfolder:", video.subfolder);
        console.log("Output type:", video.type);
        console.log("Video metadata resolved successfully.");
    } catch (error: unknown) {
        console.error("========== GENERATION FAILED ==========");
        console.error(
            error instanceof Error
                ? error.stack ?? error.message
                : String(error),
        );
        process.exitCode = 1;
    } finally {
        if (generationStarted) {
            console.log("Requesting ComfyUI model/memory cleanup...");

            try {
                await client.freeMemory();
                console.log("ComfyUI cleanup request completed.");
            } catch (cleanupError: unknown) {
                console.error(
                    "ComfyUI cleanup request failed:",
                    cleanupError instanceof Error
                        ? cleanupError.message
                        : String(cleanupError),
                );
                process.exitCode = 1;
            }
        }
    }
}

await main();

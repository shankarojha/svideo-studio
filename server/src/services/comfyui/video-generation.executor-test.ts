import {
    ComfyUIClient,
} from "./comfyui.client.js";

import {
    VideoGenerationExecutor,
} from "./video-generation.executor.js";

const client = new ComfyUIClient({
    baseUrl: "http://127.0.0.1:8188",
    pollIntervalMs: 1000,
    timeoutMs: 600000,
});

const executor =
    new VideoGenerationExecutor(client);

console.log(
    "Submitting I2V workflow to ComfyUI...",
);

try {
    const result =
        await executor.submitI2V({
            mode: "i2v",

            prompt:
                "A dark mountain road at night, cold mist drifting between the trees, cinematic folk horror atmosphere.",

            firstFrame: {
                filename: "mface.png",
                type: "input",
            },

            width: 768,
            height: 1344,
            fps: 24,
            durationSeconds: 3,

            seed: 987654321,
        });

    console.log(
        "ComfyUI accepted the workflow.",
    );

    console.log(
        "Prompt ID:",
        result.promptId,
    );
} catch (error) {
    console.error(
        "ComfyUI workflow submission failed.",
    );

    if (error instanceof Error) {
        console.error(error.message);
        console.error(error.stack);
    } else {
        console.error(error);
    }

    process.exitCode = 1;
}
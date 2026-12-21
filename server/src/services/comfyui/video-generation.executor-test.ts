import {
    ComfyUIClient,
} from "./comfyui.client.js";

import {
    VideoGenerationExecutor,
} from "./video-generation.executor.js";
import path from "node:path";

import { VideoAssetService } from "../video-asset.service.js";

const client = new ComfyUIClient({
    baseUrl: "http://127.0.0.1:8188",
    pollIntervalMs: 1000,
    timeoutMs: 600000,
});

const videoAssetService = new VideoAssetService(
    client,
    path.resolve(
        process.cwd(),
        "storage",
    ),
);

const executor = new VideoGenerationExecutor(
    client,
    videoAssetService,
);

console.log(
    "Submitting I2V workflow to ComfyUI...",
);

try {
    const result =
        await executor.submitI2V({
            mode: "i2v",

            prompt:
                "Animate the existing image where a shadow of a woman passes by the deer",

            firstFrame: {
                filename: "dowhill_1_LF.png",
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
import { comfyUIConfig } from "../../config/comfyui.js";
import { ComfyUIClient } from "./comfyui.client.js";

const client = new ComfyUIClient(comfyUIConfig);

console.log("Requesting ComfyUI memory cleanup...");

try {
    await client.freeMemory();

    console.log(
        "ComfyUI memory cleanup completed successfully.",
    );
} catch (error) {
    console.error("ComfyUI memory cleanup failed.");

    if (error instanceof Error) {
        console.error(error.message);
        console.error(error.stack);
    } else {
        console.error(error);
    }

    process.exitCode = 1;
}
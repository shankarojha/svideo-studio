import {
    videoWorkflowRegistry,
} from "./workflows/index.js";

import type {
    FFLFWorkflowInput,
    I2VWorkflowInput,
} from "./workflows/workflow.types.js";

import type {
    ComfyUIClient,
} from "./comfyui.client.js";

export class VideoGenerationExecutor {
    constructor(
        private readonly client: ComfyUIClient,
    ) { }

    async submitFFLF(
        input: FFLFWorkflowInput,
    ): Promise<{
        promptId: string;
        mode: "fflf";
    }> {
        const adapter =
            videoWorkflowRegistry.get("fflf");

        const prepared =
            adapter.prepare(input);

        const result =
            await this.client.queuePrompt(
                prepared.request,
            );

        return {
            promptId: result.prompt_id,
            mode: "fflf",
        };
    }

    async submitI2V(
        input: I2VWorkflowInput,
    ): Promise<{
        promptId: string;
        mode: "i2v";
    }> {
        const adapter =
            videoWorkflowRegistry.get("i2v");

        const prepared =
            adapter.prepare(input);

        const result =
            await this.client.queuePrompt(
                prepared.request,
            );

        return {
            promptId: result.prompt_id,
            mode: "i2v",
        };
    }
}
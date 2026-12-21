import {
    assertNodeClass,
    loadWorkflow,
    setInput,
    validatePositiveInteger,
    validatePositiveNumber,
} from "./workflow.utils.js";

import type {
    I2VWorkflowInput,
    PreparedVideoWorkflow,
    VideoWorkflowAdapter,
} from "./workflow.types.js";

const WORKFLOW_FILE = "ltxv-2b-distilled-i2v-api.json";

const NODES = {
    checkpoint: "1",
    clip: "2",
    positivePrompt: "3",
    negativePrompt: "4",
    firstFrameLoader: "5",
    conditioning: "7",
    imgToVideo: "8",
    sampler: "9",
    samplerSelect: "16",
    sigmas: "17",
    output: "11",
} as const;

export function toLtxDimension(value: number): number {
    return Math.max(64, Math.round(value / 32) * 32);
}

export function toLtxFrameCount(durationSeconds: number, fps: number): number {
    const raw = Math.max(9, Math.round(durationSeconds * fps));
    const n = Math.max(1, Math.round((raw - 1) / 8));
    return n * 8 + 1;
}

export class LTXV2BDistilledI2VAdapter
    implements VideoWorkflowAdapter<I2VWorkflowInput> {
    readonly mode = "i2v" as const;

    prepare(input: I2VWorkflowInput): PreparedVideoWorkflow {
        this.validateInput(input);

        const workflow = loadWorkflow(WORKFLOW_FILE);

        assertNodeClass(workflow, NODES.checkpoint, "CheckpointLoaderSimple");
        assertNodeClass(workflow, NODES.clip, "CLIPLoader");
        assertNodeClass(workflow, NODES.positivePrompt, "CLIPTextEncode");
        assertNodeClass(workflow, NODES.negativePrompt, "CLIPTextEncode");
        assertNodeClass(workflow, NODES.firstFrameLoader, "LoadImage");
        assertNodeClass(workflow, NODES.conditioning, "LTXVConditioning");
        assertNodeClass(workflow, NODES.imgToVideo, "LTXVImgToVideo");
        assertNodeClass(workflow, NODES.sampler, "SamplerCustom");
        assertNodeClass(workflow, NODES.samplerSelect, "KSamplerSelect");
        assertNodeClass(workflow, NODES.sigmas, "ManualSigmas");
        assertNodeClass(workflow, NODES.output, "PixaromaSaveMp4");

        setInput(workflow, NODES.positivePrompt, "text", input.prompt);
        setInput(workflow, NODES.firstFrameLoader, "image", input.firstFrame.filename);
        setInput(workflow, NODES.conditioning, "frame_rate", input.fps);
        setInput(workflow, NODES.imgToVideo, "width", toLtxDimension(input.width));
        setInput(workflow, NODES.imgToVideo, "height", toLtxDimension(input.height));
        setInput(
            workflow,
            NODES.imgToVideo,
            "length",
            toLtxFrameCount(input.durationSeconds, input.fps),
        );
        setInput(workflow, NODES.output, "fps", input.fps);

        if (input.seed !== undefined) {
            setInput(workflow, NODES.sampler, "noise_seed", input.seed);
        }

        return {
            mode: this.mode,
            workflow,
            request: {
                prompt: workflow as Record<string, unknown>,
            },
        };
    }

    private validateInput(input: I2VWorkflowInput): void {
        validatePositiveInteger(input.width, "width");
        validatePositiveInteger(input.height, "height");
        validatePositiveInteger(input.fps, "fps");
        validatePositiveNumber(input.durationSeconds, "durationSeconds");
    }
}

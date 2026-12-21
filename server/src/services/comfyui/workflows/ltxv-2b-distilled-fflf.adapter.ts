import {
    assertNodeClass,
    loadWorkflow,
    setInput,
    validatePositiveInteger,
    validatePositiveNumber,
} from "./workflow.utils.js";

import {
    toLtxDimension,
    toLtxFrameCount,
} from "./ltxv-2b-distilled-i2v.adapter.js";

import type {
    FFLFWorkflowInput,
    PreparedVideoWorkflow,
    VideoWorkflowAdapter,
} from "./workflow.types.js";

const WORKFLOW_FILE = "ltxv-2b-distilled-fflf-api.json";

const NODES = {
    checkpoint: "1",
    clip: "2",
    positivePrompt: "3",
    negativePrompt: "4",
    firstFrameLoader: "5",
    conditioning: "7",
    imgToVideo: "8",
    lastFrameLoader: "12",
    lastFrameGuide: "14",
    sampler: "9",
    samplerSelect: "16",
    sigmas: "17",
    cropGuides: "15",
    output: "11",
} as const;

export class LTXV2BDistilledFFLFAdapter
    implements VideoWorkflowAdapter<FFLFWorkflowInput> {
    readonly mode = "fflf" as const;

    prepare(input: FFLFWorkflowInput): PreparedVideoWorkflow {
        this.validateInput(input);

        const workflow = loadWorkflow(WORKFLOW_FILE);

        assertNodeClass(workflow, NODES.checkpoint, "CheckpointLoaderSimple");
        assertNodeClass(workflow, NODES.clip, "CLIPLoader");
        assertNodeClass(workflow, NODES.positivePrompt, "CLIPTextEncode");
        assertNodeClass(workflow, NODES.negativePrompt, "CLIPTextEncode");
        assertNodeClass(workflow, NODES.firstFrameLoader, "LoadImage");
        assertNodeClass(workflow, NODES.conditioning, "LTXVConditioning");
        assertNodeClass(workflow, NODES.imgToVideo, "LTXVImgToVideo");
        assertNodeClass(workflow, NODES.lastFrameLoader, "LoadImage");
        assertNodeClass(workflow, NODES.lastFrameGuide, "LTXVAddGuide");
        assertNodeClass(workflow, NODES.sampler, "SamplerCustom");
        assertNodeClass(workflow, NODES.samplerSelect, "KSamplerSelect");
        assertNodeClass(workflow, NODES.sigmas, "ManualSigmas");
        assertNodeClass(workflow, NODES.cropGuides, "LTXVCropGuides");
        assertNodeClass(workflow, NODES.output, "PixaromaSaveMp4");

        setInput(workflow, NODES.positivePrompt, "text", input.prompt);
        setInput(workflow, NODES.firstFrameLoader, "image", input.firstFrame.filename);
        setInput(
            workflow,
            NODES.lastFrameLoader,
            "image",
            input.targetLastFrame.filename,
        );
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

    private validateInput(input: FFLFWorkflowInput): void {
        validatePositiveInteger(input.width, "width");
        validatePositiveInteger(input.height, "height");
        validatePositiveInteger(input.fps, "fps");
        validatePositiveNumber(input.durationSeconds, "durationSeconds");
    }
}

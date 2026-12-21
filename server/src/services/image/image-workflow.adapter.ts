import type {
    ComfyUIHistory,
    ComfyUIImage,
    ComfyUIPromptRequest,
} from "../comfyui/comfyui.types.js";
import {
    assertNodeClass,
    loadWorkflow,
    setInput,
    validatePositiveInteger,
} from "../comfyui/workflows/workflow.utils.js";
import type { ImageWorkflowPrepareInput } from "./image.types.js";

export interface PreparedImageWorkflow {
    workflowFile: string;
    request: ComfyUIPromptRequest;
}

export interface ImageWorkflowAdapter {
    readonly modelId: "sdxl" | "sd15" | "flux_schnell";
    prepare(input: ImageWorkflowPrepareInput): PreparedImageWorkflow;
}

function snapToMultipleOf8(value: number): number {
    return Math.max(64, Math.round(value / 8) * 8);
}

class StandardCheckpointImageAdapter implements ImageWorkflowAdapter {
    constructor(
        public readonly modelId: "sdxl" | "sd15",
        private readonly txt2imgFile: string,
        private readonly img2imgFile: string,
    ) {}

    prepare(input: ImageWorkflowPrepareInput): PreparedImageWorkflow {
        validatePositiveInteger(input.width, "width");
        validatePositiveInteger(input.height, "height");
        validatePositiveInteger(input.steps, "steps");

        const width = snapToMultipleOf8(input.width);
        const height = snapToMultipleOf8(input.height);
        const useConditioning = Boolean(input.referenceImageFilename);
        const workflowFile = useConditioning ? this.img2imgFile : this.txt2imgFile;
        const workflow = loadWorkflow(workflowFile);

        assertNodeClass(workflow, "1", "CheckpointLoaderSimple");
        assertNodeClass(workflow, "2", "CLIPTextEncode");
        assertNodeClass(workflow, "3", "CLIPTextEncode");
        assertNodeClass(workflow, "5", "KSampler");
        assertNodeClass(workflow, "7", "SaveImage");

        setInput(workflow, "1", "ckpt_name", input.checkpointName);
        setInput(workflow, "2", "text", input.positivePrompt);
        setInput(workflow, "3", "text", input.negativePrompt);
        setInput(workflow, "5", "seed", input.seed);
        setInput(workflow, "5", "steps", input.steps);
        setInput(workflow, "5", "cfg", input.cfgScale);

        if (useConditioning) {
            assertNodeClass(workflow, "8", "LoadImage");
            assertNodeClass(workflow, "9", "ImageScale");
            setInput(workflow, "8", "image", input.referenceImageFilename);
            setInput(workflow, "9", "width", width);
            setInput(workflow, "9", "height", height);
            setInput(workflow, "5", "denoise", input.denoiseStrength ?? 0.62);
        } else {
            assertNodeClass(workflow, "4", "EmptyLatentImage");
            setInput(workflow, "4", "width", width);
            setInput(workflow, "4", "height", height);
        }

        return {
            workflowFile,
            request: {
                prompt: workflow as Record<string, unknown>,
            },
        };
    }
}

class FluxSchnellExperimentalAdapter implements ImageWorkflowAdapter {
    readonly modelId = "flux_schnell" as const;

    prepare(input: ImageWorkflowPrepareInput): PreparedImageWorkflow {
        // FLUX.1 schnell checkpoints packaged as standard ComfyUI checkpoints
        // also load via CheckpointLoaderSimple + cfg=1.0 when explicitly enabled.
        const fallback = new StandardCheckpointImageAdapter(
            "sdxl",
            "sdxl-txt2img-api.json",
            "sdxl-img2img-api.json",
        );
        return fallback.prepare({
            ...input,
            cfgScale: input.cfgScale || 1.0,
        });
    }
}

const adapters = new Map<ImageWorkflowAdapter["modelId"], ImageWorkflowAdapter>([
    [
        "sdxl",
        new StandardCheckpointImageAdapter(
            "sdxl",
            "sdxl-txt2img-api.json",
            "sdxl-img2img-api.json",
        ),
    ],
    [
        "sd15",
        new StandardCheckpointImageAdapter(
            "sd15",
            "sd15-txt2img-api.json",
            "sd15-img2img-api.json",
        ),
    ],
    ["flux_schnell", new FluxSchnellExperimentalAdapter()],
]);

export function getImageWorkflowAdapter(
    modelId: ImageWorkflowAdapter["modelId"],
): ImageWorkflowAdapter {
    const adapter = adapters.get(modelId);
    if (!adapter) {
        throw new Error(`No image workflow adapter registered for "${modelId}".`);
    }
    return adapter;
}

export function resolveImageOutput(
    history: ComfyUIHistory,
    promptId: string,
): ComfyUIImage {
    const execution = history[promptId];
    if (!execution?.outputs) {
        throw new Error(`ComfyUI execution ${promptId} completed without outputs.`);
    }

    for (const output of Object.values(execution.outputs)) {
        const image = output.images?.find(
            (img) => Boolean(img.filename) && img.type !== "temp",
        ) ?? output.images?.[0];

        if (image?.filename) {
            return {
                filename: image.filename,
                subfolder: image.subfolder ?? "",
                type: image.type ?? "output",
            };
        }
    }

    throw new Error(`No generated image output found for prompt ${promptId}.`);
}

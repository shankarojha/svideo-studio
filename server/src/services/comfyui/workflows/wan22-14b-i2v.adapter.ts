import { wan14bConfig } from "../../../config/wan14b.js";
import type { ComfyUIClient } from "../comfyui.client.js";
import { ComfyUIError, type ComfyUIPromptRequest } from "../comfyui.types.js";
import {
    assertNodeClass,
    loadWorkflow,
    setInput,
    validatePositiveInteger,
    validatePositiveNumber,
    type ComfyUIWorkflow,
} from "./workflow.utils.js";

const WORKFLOW_FILE = "wan22-14b-i2v-api.json";

const NODES = {
    highNoiseLoader: "1",
    lowNoiseLoader: "2",
    clip: "3",
    vae: "4",
    positivePrompt: "5",
    negativePrompt: "6",
    highSampling: "7",
    lowSampling: "8",
    startImage: "9",
    wanConditioning: "10",
    highSampler: "11",
    lowSampler: "12",
    vaeDecode: "13",
    createVideo: "14",
    saveVideo: "15",
} as const;

export interface Wan2214BI2VInput {
    mode: "i2v" | "fflf";
    prompt: string;
    negativePrompt?: string;
    startImageFilename: string;
    endImageFilename?: string;
    highNoiseGgufModel?: string;
    lowNoiseGgufModel?: string;
    textEncoderName?: string;
    vaeName?: string;
    width: number;
    height: number;
    frames: number;
    fps: number;
    steps: number;
    cfg: number;
    samplerName: string;
    scheduler: string;
    shift: number;
    seed?: number;
    splitStep?: number;
}

export interface Wan14BCapabilityReport {
    comfyuiReachable: boolean;
    ggufLoaderAvailable: boolean;
    wanI2VNodeAvailable: boolean;
    wanFflfNodeAvailable: boolean;
    advancedSamplerAvailable: boolean;
    installedGgufModels: string[];
    installedTextEncoders: string[];
    installedVaes: string[];
    missingRequirements: string[];
}

function readComboOptions(
    objectInfo: Record<string, unknown>,
    nodeClass: string,
    field: string,
): { present: boolean; options: string[] } {
    const node = objectInfo[nodeClass] as
        | { input?: { required?: Record<string, unknown[]> } }
        | undefined;
    if (!node) {
        return { present: false, options: [] };
    }
    const raw = node.input?.required?.[field]?.[0];
    return {
        present: true,
        options: Array.isArray(raw) ? raw.map(String) : [],
    };
}

export async function discoverWan14BCapabilities(
    client: ComfyUIClient,
): Promise<Wan14BCapabilityReport> {
    let info: Record<string, unknown>;
    try {
        info = await client.getObjectInfo();
    } catch {
        return {
            comfyuiReachable: false,
            ggufLoaderAvailable: false,
            wanI2VNodeAvailable: false,
            wanFflfNodeAvailable: false,
            advancedSamplerAvailable: false,
            installedGgufModels: [],
            installedTextEncoders: [],
            installedVaes: [],
            missingRequirements: ["ComfyUI is unreachable"],
        };
    }

    const gguf = readComboOptions(info, "UnetLoaderGGUF", "unet_name");
    const clip = readComboOptions(info, "CLIPLoader", "clip_name");
    const vae = readComboOptions(info, "VAELoader", "vae_name");
    const wanI2VNodeAvailable = Boolean(info["WanImageToVideo"]);
    const wanFflfNodeAvailable = Boolean(info["WanFirstLastFrameToVideo"]);
    const advancedSamplerAvailable = Boolean(info["KSamplerAdvanced"]);

    const missing: string[] = [];
    if (!gguf.present) missing.push("ComfyUI-GGUF (UnetLoaderGGUF node)");
    if (!wanI2VNodeAvailable) missing.push("WanImageToVideo node");
    if (!wanFflfNodeAvailable) missing.push("WanFirstLastFrameToVideo node");
    if (!advancedSamplerAvailable) missing.push("KSamplerAdvanced node");

    if (gguf.present) {
        if (!gguf.options.includes(wan14bConfig.highNoiseGgufModel)) {
            missing.push(`Missing HighNoise GGUF: ${wan14bConfig.highNoiseGgufModel}`);
        }
        if (!gguf.options.includes(wan14bConfig.lowNoiseGgufModel)) {
            missing.push(`Missing LowNoise GGUF: ${wan14bConfig.lowNoiseGgufModel}`);
        }
    }
    if (clip.present && !clip.options.includes(wan14bConfig.textEncoderName)) {
        missing.push(`Missing Text Encoder: ${wan14bConfig.textEncoderName}`);
    }
    if (vae.present && !vae.options.includes(wan14bConfig.vaeName)) {
        missing.push(`Missing VAE: ${wan14bConfig.vaeName}`);
    }

    return {
        comfyuiReachable: true,
        ggufLoaderAvailable: gguf.present,
        wanI2VNodeAvailable,
        wanFflfNodeAvailable,
        advancedSamplerAvailable,
        installedGgufModels: gguf.options,
        installedTextEncoders: clip.options,
        installedVaes: vae.options,
        missingRequirements: missing,
    };
}

export class Wan2214BI2VAdapter {
    prepare(input: Wan2214BI2VInput): {
        workflowFile: string;
        workflow: ComfyUIWorkflow;
        request: ComfyUIPromptRequest;
    } {
        validatePositiveInteger(input.width, "width");
        validatePositiveInteger(input.height, "height");
        validatePositiveInteger(input.frames, "frames");
        validatePositiveInteger(input.fps, "fps");
        validatePositiveInteger(input.steps, "steps");
        validatePositiveNumber(input.cfg, "cfg");
        validatePositiveNumber(input.shift, "shift");

        if (!input.startImageFilename?.trim()) {
            throw new ComfyUIError(
                "Wan 2.2 14B I2V requires a starting first frame image.",
            );
        }

        if (input.mode === "fflf" && !input.endImageFilename?.trim()) {
            throw new ComfyUIError(
                "Wan 2.2 14B FFLF mode requires both start and end frame images.",
            );
        }

        const workflow = loadWorkflow(WORKFLOW_FILE);

        assertNodeClass(workflow, NODES.highNoiseLoader, "UnetLoaderGGUF");
        assertNodeClass(workflow, NODES.lowNoiseLoader, "UnetLoaderGGUF");
        assertNodeClass(workflow, NODES.clip, "CLIPLoader");
        assertNodeClass(workflow, NODES.vae, "VAELoader");
        assertNodeClass(workflow, NODES.highSampler, "KSamplerAdvanced");
        assertNodeClass(workflow, NODES.lowSampler, "KSamplerAdvanced");
        assertNodeClass(workflow, NODES.createVideo, "CreateVideo");
        assertNodeClass(workflow, NODES.saveVideo, "SaveVideo");

        setInput(
            workflow,
            NODES.highNoiseLoader,
            "unet_name",
            input.highNoiseGgufModel ?? wan14bConfig.highNoiseGgufModel,
        );
        setInput(
            workflow,
            NODES.lowNoiseLoader,
            "unet_name",
            input.lowNoiseGgufModel ?? wan14bConfig.lowNoiseGgufModel,
        );
        setInput(
            workflow,
            NODES.clip,
            "clip_name",
            input.textEncoderName ?? wan14bConfig.textEncoderName,
        );
        setInput(workflow, NODES.vae, "vae_name", input.vaeName ?? wan14bConfig.vaeName);

        setInput(workflow, NODES.positivePrompt, "text", input.prompt.trim());
        if (input.negativePrompt?.trim()) {
            setInput(workflow, NODES.negativePrompt, "text", input.negativePrompt.trim());
        }

        setInput(workflow, NODES.highSampling, "shift", input.shift);
        setInput(workflow, NODES.lowSampling, "shift", input.shift);
        setInput(workflow, NODES.startImage, "image", input.startImageFilename);

        if (input.mode === "fflf" && input.endImageFilename) {
            const endNodeId = "16";
            workflow[endNodeId] = {
                class_type: "LoadImage",
                inputs: {
                    image: input.endImageFilename,
                },
                _meta: { title: "Load End Image" },
            };
            workflow[NODES.wanConditioning] = {
                class_type: "WanFirstLastFrameToVideo",
                inputs: {
                    positive: [NODES.positivePrompt, 0],
                    negative: [NODES.negativePrompt, 0],
                    vae: [NODES.vae, 0],
                    start_image: [NODES.startImage, 0],
                    end_image: [endNodeId, 0],
                    width: input.width,
                    height: input.height,
                    length: input.frames,
                    batch_size: 1,
                },
                _meta: { title: "Wan 2.2 14B FFLF Conditioning" },
            };
        } else {
            setInput(workflow, NODES.wanConditioning, "width", input.width);
            setInput(workflow, NODES.wanConditioning, "height", input.height);
            setInput(workflow, NODES.wanConditioning, "length", input.frames);
        }

        const splitStep =
            input.splitStep ?? Math.max(1, Math.floor(input.steps / 2));
        const seed = input.seed ?? 424242;

        setInput(workflow, NODES.highSampler, "noise_seed", seed);
        setInput(workflow, NODES.highSampler, "steps", input.steps);
        setInput(workflow, NODES.highSampler, "cfg", input.cfg);
        setInput(workflow, NODES.highSampler, "sampler_name", input.samplerName);
        setInput(workflow, NODES.highSampler, "scheduler", input.scheduler);
        setInput(workflow, NODES.highSampler, "start_at_step", 0);
        setInput(workflow, NODES.highSampler, "end_at_step", splitStep);

        setInput(workflow, NODES.lowSampler, "noise_seed", 0);
        setInput(workflow, NODES.lowSampler, "steps", input.steps);
        setInput(workflow, NODES.lowSampler, "cfg", input.cfg);
        setInput(workflow, NODES.lowSampler, "sampler_name", input.samplerName);
        setInput(workflow, NODES.lowSampler, "scheduler", input.scheduler);
        setInput(workflow, NODES.lowSampler, "start_at_step", splitStep);
        setInput(workflow, NODES.lowSampler, "end_at_step", 10000);

        setInput(workflow, NODES.createVideo, "fps", input.fps);

        return {
            workflowFile: WORKFLOW_FILE,
            workflow,
            request: { prompt: workflow },
        };
    }
}

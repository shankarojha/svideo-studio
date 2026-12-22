import { wanConfig, type WanLoaderType } from "../../../config/wan.js";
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

const WORKFLOW_FILE = "wan22-ti2v-5b-api.json";

const NODES = {
    loader: "1",
    clip: "2",
    vae: "3",
    positivePrompt: "4",
    negativePrompt: "5",
    sampling: "6",
    latent: "7",
    sampler: "8",
    vaeDecode: "9",
    createVideo: "10",
    saveVideo: "11",
    startImage: "12",
} as const;

export const MAX_WAN_CUSTOM_LORAS = 3;
export const DEFAULT_WAN_LORA_STRENGTH = 0.8;
export const MIN_WAN_LORA_STRENGTH = -2.0;
export const MAX_WAN_LORA_STRENGTH = 2.0;

const KNOWN_INCOMPATIBLE_14B_OR_LTX_LORAS = [
    "lightx2v_4steps",
    "high_noise",
    "low_noise",
    "a14b",
    "14b",
    "ltx",
    "minimax",
];

export interface WanCustomLoraSpec {
    enabled: boolean;
    loraName: string;
    strength?: number;
}

export interface Wan22TI2V5BInput {
    mode: "t2v" | "i2v";
    prompt: string;
    negativePrompt?: string;
    startImageFilename?: string;
    loaderType?: WanLoaderType;
    diffusionModelName?: string;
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
    speedLora?: {
        enabled: boolean;
        loraName?: string;
        strength?: number;
    };
    customLoras?: WanCustomLoraSpec[];
}

export interface WanCapabilityReport {
    comfyuiReachable: boolean;
    ggufLoaderAvailable: boolean;
    unetLoaderAvailable: boolean;
    loraLoaderAvailable: boolean;
    wanLatentNodeAvailable: boolean;
    installedDiffusionModels: string[];
    installedGgufModels: string[];
    installedTextEncoders: string[];
    installedVaes: string[];
    installedLoras: string[];
    missingRequirements: string[];
    speedLoraSupported: boolean;
    speedLoraReason: string;
}

export function toWanDimension(value: number): number {
    return Math.max(32, Math.round(value / 32) * 32);
}

/**
 * Snaps frame count to the nearest 4n + 1 value (minimum 5).
 */
export function toWanFrameCount(frames: number): number {
    const clamped = Math.max(5, Math.round(frames));
    const n = Math.max(1, Math.round((clamped - 1) / 4));
    return n * 4 + 1;
}

export function isWanCompatibleLoraName(loraName: string): boolean {
    const lower = loraName.toLowerCase();
    return !KNOWN_INCOMPATIBLE_14B_OR_LTX_LORAS.some((marker) =>
        lower.includes(marker),
    );
}

export function filterWanCompatibleLoras(loras: string[]): string[] {
    return loras.filter((name) => isWanCompatibleLoraName(name));
}

export function assertWanCompatibleLoraName(loraName: string): void {
    const lower = loraName.toLowerCase();
    for (const marker of KNOWN_INCOMPATIBLE_14B_OR_LTX_LORAS) {
        if (lower.includes(marker)) {
            throw new ComfyUIError(
                `LoRA "${loraName}" appears to target 14B/LTX/MiniMax ("${marker}") and must NOT be applied to Wan 2.2 TI2V-5B.`,
            );
        }
    }
}

function extractComboOptions(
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

export async function discoverWanCapabilities(
    client: ComfyUIClient,
): Promise<WanCapabilityReport> {
    let info: Record<string, unknown>;
    try {
        info = await client.getObjectInfo();
    } catch {
        return {
            comfyuiReachable: false,
            ggufLoaderAvailable: false,
            unetLoaderAvailable: false,
            loraLoaderAvailable: false,
            wanLatentNodeAvailable: false,
            installedDiffusionModels: [],
            installedGgufModels: [],
            installedTextEncoders: [],
            installedVaes: [],
            installedLoras: [],
            missingRequirements: ["ComfyUI is not reachable at the configured URL."],
            speedLoraSupported: false,
            speedLoraReason: wanConfig.speedLoraNote,
        };
    }

    const gguf = extractComboOptions(info, "UnetLoaderGGUF", "unet_name");
    const unet = extractComboOptions(info, "UNETLoader", "unet_name");
    const clip = extractComboOptions(info, "CLIPLoader", "clip_name");
    const vae = extractComboOptions(info, "VAELoader", "vae_name");
    const lora = extractComboOptions(info, "LoraLoaderModelOnly", "lora_name");
    const wanLatentPresent = Boolean(info.Wan22ImageToVideoLatent);

    const missing: string[] = [];
    if (wanConfig.loaderType === "gguf" && !gguf.present) {
        missing.push("Custom node UnetLoaderGGUF (install ComfyUI-GGUF + gguf package)");
    }
    if (!wanLatentPresent) {
        missing.push("Built-in node Wan22ImageToVideoLatent");
    }
    if (!lora.present) {
        missing.push("Built-in node LoraLoaderModelOnly");
    }

    const expectedDiffusion =
        wanConfig.loaderType === "gguf"
            ? wanConfig.ggufModelName
            : wanConfig.fp16ModelName;
    const availableDiffusion =
        wanConfig.loaderType === "gguf" ? gguf.options : unet.options;

    if (!availableDiffusion.includes(expectedDiffusion)) {
        missing.push(
            `Diffusion model "${expectedDiffusion}" (expected in ComfyUI/models/diffusion_models or unet)`,
        );
    }
    if (!clip.options.includes(wanConfig.textEncoderName)) {
        missing.push(
            `Text encoder "${wanConfig.textEncoderName}" (expected in ComfyUI/models/clip or text_encoders)`,
        );
    }
    if (!vae.options.includes(wanConfig.vaeName)) {
        missing.push(
            `VAE "${wanConfig.vaeName}" (expected in ComfyUI/models/vae)`,
        );
    }

    return {
        comfyuiReachable: true,
        ggufLoaderAvailable: gguf.present,
        unetLoaderAvailable: unet.present,
        loraLoaderAvailable: lora.present,
        wanLatentNodeAvailable: wanLatentPresent,
        installedDiffusionModels: unet.options,
        installedGgufModels: gguf.options,
        installedTextEncoders: clip.options,
        installedVaes: vae.options,
        installedLoras: lora.options,
        missingRequirements: missing,
        speedLoraSupported: false,
        speedLoraReason: wanConfig.speedLoraNote,
    };
}

export class Wan22TI2V5BAdapter {
    prepare(
        input: Wan22TI2V5BInput,
        availableLoras?: string[],
    ): {
        workflowFile: string;
        workflow: ComfyUIWorkflow;
        request: ComfyUIPromptRequest;
        appliedLoras: Array<{ nodeId: string; loraName: string; strength: number }>;
    } {
        validatePositiveInteger(input.width, "width");
        validatePositiveInteger(input.height, "height");
        validatePositiveInteger(input.frames, "frames");
        validatePositiveInteger(input.fps, "fps");
        validatePositiveInteger(input.steps, "steps");
        validatePositiveNumber(input.cfg, "cfg");
        validatePositiveNumber(input.shift, "shift");

        if (input.speedLora?.enabled) {
            throw new ComfyUIError(
                `Speed LoRA is disabled: ${wanConfig.speedLoraNote}`,
            );
        }

        const customLoras = (input.customLoras ?? []).filter((l) => l.enabled);
        if (customLoras.length > MAX_WAN_CUSTOM_LORAS) {
            throw new ComfyUIError(
                `At most ${MAX_WAN_CUSTOM_LORAS} custom LoRAs are supported.`,
            );
        }

        const workflow = loadWorkflow(WORKFLOW_FILE);
        assertNodeClass(workflow, NODES.clip, "CLIPLoader");
        assertNodeClass(workflow, NODES.vae, "VAELoader");
        assertNodeClass(workflow, NODES.positivePrompt, "CLIPTextEncode");
        assertNodeClass(workflow, NODES.negativePrompt, "CLIPTextEncode");
        assertNodeClass(workflow, NODES.sampling, "ModelSamplingSD3");
        assertNodeClass(workflow, NODES.latent, "Wan22ImageToVideoLatent");
        assertNodeClass(workflow, NODES.sampler, "KSampler");
        assertNodeClass(workflow, NODES.vaeDecode, "VAEDecode");
        assertNodeClass(workflow, NODES.createVideo, "CreateVideo");
        assertNodeClass(workflow, NODES.saveVideo, "SaveVideo");

        const loaderType = input.loaderType ?? wanConfig.loaderType;
        if (loaderType === "unet") {
            workflow[NODES.loader] = {
                class_type: "UNETLoader",
                inputs: {
                    unet_name: input.diffusionModelName ?? wanConfig.fp16ModelName,
                    weight_dtype: "default",
                },
                _meta: { title: "Load Wan 2.2 TI2V-5B Diffusion Model (FP16)" },
            };
        } else {
            assertNodeClass(workflow, NODES.loader, "UnetLoaderGGUF");
            setInput(
                workflow,
                NODES.loader,
                "unet_name",
                input.diffusionModelName ?? wanConfig.ggufModelName,
            );
        }

        setInput(
            workflow,
            NODES.clip,
            "clip_name",
            input.textEncoderName ?? wanConfig.textEncoderName,
        );
        setInput(workflow, NODES.clip, "type", "wan");
        setInput(workflow, NODES.vae, "vae_name", input.vaeName ?? wanConfig.vaeName);
        setInput(workflow, NODES.positivePrompt, "text", input.prompt);

        if (input.negativePrompt !== undefined) {
            setInput(workflow, NODES.negativePrompt, "text", input.negativePrompt);
        }

        // Dynamic LoraLoaderModelOnly chaining between loader ("1") and ModelSamplingSD3 ("6").
        let currentModelRef: [string, number] = [NODES.loader, 0];
        const appliedLoras: Array<{ nodeId: string; loraName: string; strength: number }> = [];

        customLoras.forEach((loraSpec, idx) => {
            if (!loraSpec.loraName?.trim()) {
                throw new ComfyUIError(`Custom LoRA ${idx + 1} is enabled but has no filename.`);
            }
            assertWanCompatibleLoraName(loraSpec.loraName);

            if (availableLoras && !availableLoras.includes(loraSpec.loraName)) {
                throw new ComfyUIError(
                    `LoRA "${loraSpec.loraName}" is not installed in ComfyUI. Available LoRAs: [${availableLoras.join(", ") || "none"}].`,
                );
            }

            const strength = loraSpec.strength ?? DEFAULT_WAN_LORA_STRENGTH;
            if (
                !Number.isFinite(strength) ||
                strength < MIN_WAN_LORA_STRENGTH ||
                strength > MAX_WAN_LORA_STRENGTH
            ) {
                throw new ComfyUIError(
                    `LoRA strength for "${loraSpec.loraName}" must be between ${MIN_WAN_LORA_STRENGTH} and ${MAX_WAN_LORA_STRENGTH}.`,
                );
            }

            const nodeId = String(20 + idx);
            workflow[nodeId] = {
                class_type: "LoraLoaderModelOnly",
                inputs: {
                    model: currentModelRef,
                    lora_name: loraSpec.loraName,
                    strength_model: strength,
                },
                _meta: { title: `Wan Custom LoRA ${idx + 1}` },
            };
            currentModelRef = [nodeId, 0];
            appliedLoras.push({ nodeId, loraName: loraSpec.loraName, strength });
        });

        setInput(workflow, NODES.sampling, "model", currentModelRef);
        setInput(workflow, NODES.sampling, "shift", input.shift);

        setInput(workflow, NODES.latent, "width", toWanDimension(input.width));
        setInput(workflow, NODES.latent, "height", toWanDimension(input.height));
        setInput(workflow, NODES.latent, "length", toWanFrameCount(input.frames));

        if (input.mode === "i2v") {
            if (!input.startImageFilename) {
                throw new ComfyUIError("startImageFilename is required in Wan I2V mode.");
            }
            workflow[NODES.startImage] = {
                class_type: "LoadImage",
                inputs: { image: input.startImageFilename },
                _meta: { title: "Load Start Image" },
            };
            setInput(workflow, NODES.latent, "start_image", [NODES.startImage, 0]);
        } else {
            delete workflow[NODES.latent]!.inputs.start_image;
        }

        if (input.seed !== undefined) {
            setInput(workflow, NODES.sampler, "seed", input.seed);
        }
        setInput(workflow, NODES.sampler, "steps", input.steps);
        setInput(workflow, NODES.sampler, "cfg", input.cfg);
        setInput(workflow, NODES.sampler, "sampler_name", input.samplerName);
        setInput(workflow, NODES.sampler, "scheduler", input.scheduler);

        setInput(workflow, NODES.createVideo, "fps", input.fps);

        return {
            workflowFile: WORKFLOW_FILE,
            workflow,
            request: {
                prompt: workflow as Record<string, unknown>,
            },
            appliedLoras,
        };
    }
}

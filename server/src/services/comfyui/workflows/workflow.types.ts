import type { ComfyUIPromptRequest } from "../comfyui.types.js";

export type VideoGenerationMode = "fflf" | "i2v";

export interface WorkflowImageReference {
    filename: string;
    subfolder?: string;
    type?: "input" | "output" | "temp";
}

export interface VideoWorkflowInput {
    prompt: string;
    firstFrame: WorkflowImageReference;

    width: number;
    height: number;
    fps: number;
    durationSeconds: number;

    seed?: number;
}

export interface FFLFWorkflowInput extends VideoWorkflowInput {
    mode: "fflf";
    targetLastFrame: WorkflowImageReference;
}

export interface I2VWorkflowInput extends VideoWorkflowInput {
    mode: "i2v";
}

export interface PreparedVideoWorkflow {
    mode: VideoGenerationMode;
    workflow: Record<string, unknown>;
    request: ComfyUIPromptRequest;
}

export interface VideoWorkflowAdapter<
    TInput extends FFLFWorkflowInput | I2VWorkflowInput,
> {
    readonly mode: TInput["mode"];

    prepare(input: TInput): PreparedVideoWorkflow;
}
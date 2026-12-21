export type FrameType = "first" | "last";

export type ImageGenerationStatus =
    | "queued"
    | "running"
    | "completed"
    | "failed"
    | "cancelled";

export interface ShotImageConfig {
    generateFrames: boolean;
    firstFramePrompt: string | null;
    lastFramePrompt: string | null;
    imageNegativePrompt: string | null;
    imageWidth: number | null;
    imageHeight: number | null;
    imageSeed: number | null;
    imageSteps: number | null;
    imageCfgScale: number | null;
    imageModelName: string | null;
    activeFirstFrameGenerationId: string | null;
    activeLastFrameGenerationId: string | null;
}

export interface FramePromptContextInput {
    sceneDescription: string;
    characterAppearance?: string | null;
    clothing?: string | null;
    environment?: string | null;
    lighting?: string | null;
    weather?: string | null;
    cameraPerspective?: string | null;
    artDirection?: string | null;
    colorGrading?: string | null;
    sceneObjects?: string | null;
    firstStateAction?: string | null;
    lastStateOutcome?: string | null;
}

export interface DerivedFramePromptPair {
    firstFramePrompt: string;
    lastFramePrompt: string;
    negativePrompt: string;
}

export interface ImageWorkflowPrepareInput {
    modelId: "sdxl" | "sd15" | "flux_schnell";
    checkpointName: string;
    positivePrompt: string;
    negativePrompt: string;
    width: number;
    height: number;
    seed: number;
    steps: number;
    cfgScale: number;
    referenceImageFilename?: string | null;
    denoiseStrength?: number;
}

export interface ImageModelStatus {
    id: "sdxl" | "sd15" | "flux_schnell";
    label: string;
    checkpointName: string;
    installed: boolean;
    supportedByHardware: boolean;
    requiresCpuOffload: boolean;
    rocmStatus: "compatible" | "experimental_untested";
    estimatedVramGb: string;
    defaultWidth: number;
    defaultHeight: number;
    defaultSteps: number;
    defaultCfgScale: number;
    notes: string;
}

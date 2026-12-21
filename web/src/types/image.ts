export type FrameType = "first" | "last";
export type ImageModelFamily = "sdxl" | "sd15" | "flux_schnell";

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

export interface ImageGenerationRecord {
  id: string;
  project_id: string | null;
  shot_id: string;
  frame_type: FrameType;
  model_name: string | null;
  prompt: string;
  negative_prompt: string | null;
  input_image_path: string | null;
  output_image_path: string | null;
  seed: number | null;
  width: number | null;
  height: number | null;
  steps: number | null;
  cfg_scale: number | null;
  status: "queued" | "running" | "completed" | "failed" | "cancelled";
  error_message: string | null;
  is_approved: boolean;
  is_active: boolean;
  created_at: string;
}

export interface ImageModelStatus {
  id: ImageModelFamily;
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

export interface ImageSystemStatus {
  comfyuiReachable: boolean;
  installedCheckpoints: string[];
  requireGpu: boolean;
  defaultModelId: ImageModelFamily;
  models: ImageModelStatus[];
  lifecycle: {
    loadedModel: string | null;
    phase: string;
    lastError: string | null;
  };
  memory: {
    systemRamTotalMb: number;
    systemRamFreeMb: number;
    gpuName: string | null;
    vramTotalMb: number | null;
    vramFreeMb: number | null;
    comfyuiReachable: boolean;
  } | null;
}

export interface ShotImageOverview {
  shotId: string;
  projectId: string;
  shotNumber: number;
  videoMode: string | null;
  inputImagePath: string | null;
  lastFramePath: string | null;
  config: ShotImageConfig;
  generations: ImageGenerationRecord[];
}

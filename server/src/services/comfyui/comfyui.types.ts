export interface ComfyUIConfig {
  baseUrl: string;
  pollIntervalMs: number;
  timeoutMs: number;
}

export interface ComfyUIPromptRequest {
  prompt: Record<string, unknown>;
  client_id?: string;
  extra_data?: Record<string, unknown>;
}

export interface ComfyUIPromptResponse {
  prompt_id: string;
  number?: number;
  node_errors?: Record<string, unknown>;
}

export interface ComfyUIHistory {
  [promptId: string]: {
    prompt?: unknown;
    outputs?: Record<string, ComfyUIOutput>;
    status?: {
      status_str?: string;
      completed?: boolean;
      messages?: unknown[];
    };
  };
}

// export interface ComfyUIOutput {
//   images?: ComfyUIImage[];
//   gifs?: ComfyUIImage[];
//   videos?: ComfyUIVideo[];
//   audio?: unknown[];
// }

export interface ComfyUIOutput {
  images?: ComfyUIImage[];
  gifs?: ComfyUIImage[];
  videos?: ComfyUIVideo[];
  pixaroma_videos?: ComfyUIVideo[];
  audio?: unknown[];
  [key: string]: unknown;
}

// export interface ComfyUIImage {
//   filename: string;
//   subfolder: string;
//   type: string;
// }

// export interface ComfyUIVideo {
//   filename: string;
//   subfolder: string;
//   type: string;
// }

export interface ComfyUIImage {
  filename: string;
  subfolder: string;
  type: string;
  format?: string;
}

export interface ComfyUIVideo {
  filename: string;
  subfolder: string;
  type: string;
  format?: string;
}

export interface ComfyUIUploadResponse {
  name: string;
  subfolder: string;
  type: string;
  [key: string]: unknown;
}

export interface ComfyUISystemStats {
  system?: Record<string, unknown>;
  devices?: Array<Record<string, unknown>>;
  [key: string]: unknown;
}

export interface ComfyUIViewParams {
  filename: string;
  subfolder?: string;
  type?: string;
  preview?: string;
  channel?: string;
}

export interface ComfyUIWaitOptions {
  pollIntervalMs?: number;
  timeoutMs?: number;
}

export class ComfyUIError extends Error {
  readonly status: number | undefined;
  readonly endpoint: string | undefined;
  readonly promptId: string | undefined;
  readonly responseBody?: unknown;

  constructor(
    message: string,
    options?: {
      status?: number;
      endpoint?: string;
      promptId?: string;
      responseBody?: unknown;
    },
  ) {
    super(message);

    this.name = "ComfyUIError";

    this.status = options?.status;
    this.endpoint = options?.endpoint;
    this.promptId = options?.promptId;
    this.responseBody = options?.responseBody;
  }
}
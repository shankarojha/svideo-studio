import axios, {
  type AxiosError,
  type AxiosInstance,
  type AxiosRequestConfig,
} from "axios";
import fs from "node:fs";
import path from "node:path";
import FormData from "form-data";

import {
  ComfyUIError,
  type ComfyUIConfig,
  type ComfyUIHistory,
  type ComfyUIImage,
  type ComfyUIPromptRequest,
  type ComfyUIPromptResponse,
  type ComfyUIUploadResponse,
  type ComfyUISystemStats,
  type ComfyUIViewParams,
  type ComfyUIWaitOptions,
} from "./comfyui.types.js";

export class ComfyUIClient {
  private readonly http: AxiosInstance;
  private readonly config: ComfyUIConfig;

  constructor(config: ComfyUIConfig) {
    this.config = config;

    this.http = axios.create({
      baseURL: config.baseUrl.replace(/\/+$/, ""),
      timeout: config.timeoutMs,
    });
  }

  async getSystemStats(): Promise<ComfyUISystemStats> {
    return this.request<ComfyUISystemStats>({
      method: "GET",
      url: "/system_stats",
    });
  }

  async getObjectInfo(
    nodeClass?: string,
  ): Promise<Record<string, unknown>> {
    const suffix = nodeClass
      ? `/${encodeURIComponent(nodeClass)}`
      : "";
    return this.request<Record<string, unknown>>({
      method: "GET",
      url: `/object_info${suffix}`,
    });
  }

  async interrupt(): Promise<void> {
    await this.request<unknown>({
      method: "POST",
      url: "/interrupt",
      data: {},
    });
  }

  async uploadImage(
    filePath: string,
    options?: {
      overwrite?: boolean;
      type?: "input" | "output" | "temp";
      subfolder?: string;
    },
  ): Promise<ComfyUIUploadResponse> {
    const resolvedPath = path.resolve(filePath);

    await fs.promises.access(resolvedPath, fs.constants.R_OK);

    const form = new FormData();

    form.append("image", fs.createReadStream(resolvedPath));

    if (options?.overwrite !== undefined) {
      form.append("overwrite", String(options.overwrite));
    }

    if (options?.type) {
      form.append("type", options.type);
    }

    if (options?.subfolder) {
      form.append("subfolder", options.subfolder);
    }

    try {
      const response =
        await this.http.post<ComfyUIUploadResponse>(
          "/upload/image",
          form,
          {
            headers: form.getHeaders(),
            maxContentLength: Infinity,
            maxBodyLength: Infinity,
          },
        );

      return response.data;
    } catch (error) {
      throw this.toComfyUIError(
        error,
        "POST /upload/image",
      );
    }
  }

  async queuePrompt(
    request: ComfyUIPromptRequest,
  ): Promise<ComfyUIPromptResponse> {
    return this.request<ComfyUIPromptResponse>({
      method: "POST",
      url: "/prompt",
      data: request,
    });
  }

  async getHistory(
    promptId: string,
  ): Promise<ComfyUIHistory> {
    return this.request<ComfyUIHistory>({
      method: "GET",
      url: `/history/${encodeURIComponent(promptId)}`,
    });
  }

  async getView(
    params: ComfyUIViewParams,
  ): Promise<Buffer> {
    try {
      const response = await this.http.get<Buffer>("/view", {
        params,
        responseType: "arraybuffer",
      });

      return Buffer.from(response.data);
    } catch (error) {
      throw this.toComfyUIError(
        error,
        "GET /view",
      );
    }
  }

  async waitForCompletion(
    promptId: string,
    options?: ComfyUIWaitOptions & { signal?: AbortSignal },
  ): Promise<ComfyUIHistory> {
    const pollIntervalMs =
      options?.pollIntervalMs ??
      this.config.pollIntervalMs;

    const timeoutMs =
      options?.timeoutMs ??
      this.config.timeoutMs;

    const startedAt = Date.now();

    while (Date.now() - startedAt < timeoutMs) {
      if (options?.signal?.aborted) {
        try {
          await this.interrupt();
        } catch {
          // Best-effort ComfyUI interrupt on cancellation.
        }
        throw new ComfyUIError(
          `ComfyUI prompt ${promptId} was cancelled`,
          {
            endpoint: `/history/${promptId}`,
            promptId,
          },
        );
      }

      const history = await this.getHistory(promptId);

      const execution = history[promptId];

      if (execution) {
        const status = execution.status;

        if (status?.completed === true) {
          return history;
        }

        if (
          status?.status_str === "error" ||
          status?.status_str === "failed"
        ) {
          throw new ComfyUIError(
            `ComfyUI execution failed for prompt ${promptId}`,
            {
              endpoint: `/history/${promptId}`,
              promptId,
              responseBody: execution,
            },
          );
        }

        if (status?.messages) {
          const failed = this.containsExecutionError(
            status.messages,
          );

          if (failed) {
            throw new ComfyUIError(
              `ComfyUI reported an execution error for prompt ${promptId}`,
              {
                endpoint: `/history/${promptId}`,
                promptId,
                responseBody: execution,
              },
            );
          }
        }
      }

      await this.sleep(pollIntervalMs);
    }

    throw new ComfyUIError(
      `ComfyUI prompt timed out after ${timeoutMs}ms`,
      {
        endpoint: `/history/${promptId}`,
        promptId,
      },
    );
  }

  private async request<T>(
    config: AxiosRequestConfig,
  ): Promise<T> {
    try {
      const response = await this.http.request<T>(config);

      return response.data;
    } catch (error) {
      throw this.toComfyUIError(
        error,
        `${config.method ?? "GET"} ${config.url ?? ""}`,
      );
    }
  }

  private toComfyUIError(
    error: unknown,
    endpoint: string,
  ): ComfyUIError {
    if (axios.isAxiosError(error)) {
      const axiosError = error as AxiosError;

      return new ComfyUIError(
        this.getAxiosErrorMessage(axiosError),
        {
          ...(axiosError.response?.status === undefined
            ? {}
            : { status: axiosError.response.status }),
          endpoint,
          responseBody: axiosError.response?.data,
        },
      );
    }

    if (error instanceof Error) {
      return new ComfyUIError(error.message, {
        endpoint,
      });
    }

    return new ComfyUIError(
      "Unknown ComfyUI request error",
      {
        endpoint,
        responseBody: error,
      },
    );
  }

  private getAxiosErrorMessage(
    error: AxiosError,
  ): string {
    if (error.code === "ECONNREFUSED") {
      return "Unable to connect to ComfyUI. Make sure ComfyUI is running.";
    }

    if (error.code === "ETIMEDOUT") {
      return "ComfyUI request timed out.";
    }

    if (error.response?.data) {
      return `ComfyUI request failed with status ${error.response.status}`;
    }

    return error.message || "ComfyUI request failed";
  }

  private containsExecutionError(
    messages: unknown[],
  ): boolean {
    return messages.some((message) => {
      if (!Array.isArray(message)) {
        return false;
      }

      const text = JSON.stringify(message).toLowerCase();

      return (
        text.includes("error") ||
        text.includes("exception") ||
        text.includes("failed")
      );
    });
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => {
      setTimeout(resolve, ms);
    });
  }

  async freeMemory(): Promise<void> {
    await this.http.post("/free", {
      unload_models: true,
      free_memory: true,
    });
  }
}
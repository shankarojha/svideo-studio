import type { ComfyUIConfig } from "../services/comfyui/comfyui.types.js";

const parsePositiveInteger = (
  value: string | undefined,
  fallback: number,
): number => {
  if (!value) {
    return fallback;
  }

  const parsed = Number(value);

  if (!Number.isInteger(parsed) || parsed <= 0) {
    return fallback;
  }

  return parsed;
};

export const comfyUIConfig: ComfyUIConfig = {
  baseUrl:
    process.env.COMFYUI_BASE_URL ??
    "http://127.0.0.1:8188",

  pollIntervalMs: parsePositiveInteger(
    process.env.COMFYUI_POLL_INTERVAL_MS,
    1000,
  ),

  timeoutMs: parsePositiveInteger(
    process.env.COMFYUI_TIMEOUT_MS,
    10 * 60 * 1000,
  ),
};
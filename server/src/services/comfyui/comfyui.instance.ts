import { comfyUIConfig } from "../../config/comfyui.js";
import { ComfyUIClient } from "./comfyui.client.js";

export const comfyUIClient =
    new ComfyUIClient(comfyUIConfig);
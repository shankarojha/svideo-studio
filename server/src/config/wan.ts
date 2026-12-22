export type WanLoaderType = "gguf" | "unet";

export interface WanModelConfig {
    loaderType: WanLoaderType;
    ggufModelName: string;
    fp16ModelName: string;
    textEncoderName: string;
    vaeName: string;
    defaultWidth: number;
    defaultHeight: number;
    defaultFrames: number;
    defaultFps: number;
    defaultSteps: number;
    defaultCfg: number;
    defaultSampler: string;
    defaultScheduler: string;
    defaultShift: number;
    speedLoraEnabled: boolean;
    speedLoraNote: string;
    hsaOverrideGfxVersionEnabled: boolean;
}

export const wanConfig: WanModelConfig = {
    loaderType:
        (process.env.WAN_LOADER_TYPE as WanLoaderType | undefined) ?? "gguf",
    ggufModelName:
        process.env.WAN_GGUF_MODEL ?? "Wan2.2-TI2V-5B-Q8_0.gguf",
    fp16ModelName:
        process.env.WAN_FP16_MODEL ?? "wan2.2_ti2v_5B_fp16.safetensors",
    textEncoderName:
        process.env.WAN_TEXT_ENCODER ?? "umt5_xxl_fp8_e4m3fn_scaled.safetensors",
    vaeName:
        process.env.WAN_VAE ?? "wan2.2_vae.safetensors",
    defaultWidth: Number(process.env.WAN_DEFAULT_WIDTH ?? 832),
    defaultHeight: Number(process.env.WAN_DEFAULT_HEIGHT ?? 480),
    defaultFrames: Number(process.env.WAN_DEFAULT_FRAMES ?? 73),
    defaultFps: Number(process.env.WAN_DEFAULT_FPS ?? 24),
    defaultSteps: Number(process.env.WAN_DEFAULT_STEPS ?? 20),
    defaultCfg: Number(process.env.WAN_DEFAULT_CFG ?? 5.0),
    defaultSampler: process.env.WAN_DEFAULT_SAMPLER ?? "uni_pc",
    defaultScheduler: process.env.WAN_DEFAULT_SCHEDULER ?? "simple",
    defaultShift: Number(process.env.WAN_DEFAULT_SHIFT ?? 8.0),
    // No verified Wan 2.2 TI2V-5B LightX2V 4-step LoRA exists (14B T2V/I2V only).
    speedLoraEnabled: false,
    speedLoraNote:
        "Speed LoRA support remains pending: wan2.2_t2v_lightx2v_4steps_lora_v1.1_high_noise.safetensors belongs to Wan 2.2 14B MoE, not TI2V-5B.",
    hsaOverrideGfxVersionEnabled:
        process.env.WAN_ENABLE_HSA_OVERRIDE === "true",
};

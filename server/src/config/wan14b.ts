export interface Wan14BModelConfig {
    highNoiseGgufModel: string;
    lowNoiseGgufModel: string;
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
    lightx2vEnabled: boolean;
}

export const wan14bConfig: Wan14BModelConfig = {
    highNoiseGgufModel:
        process.env.WAN14B_HIGH_NOISE_GGUF ??
        "Wan2.2-I2V-A14B-HighNoise-Q4_K_M.gguf",
    lowNoiseGgufModel:
        process.env.WAN14B_LOW_NOISE_GGUF ??
        "Wan2.2-I2V-A14B-LowNoise-Q4_K_M.gguf",
    textEncoderName:
        process.env.WAN14B_TEXT_ENCODER ??
        "umt5_xxl_fp8_e4m3fn_scaled.safetensors",
    vaeName: process.env.WAN14B_VAE ?? "wan_2.1_vae.safetensors",
    defaultWidth: Number(process.env.WAN14B_DEFAULT_WIDTH ?? 832),
    defaultHeight: Number(process.env.WAN14B_DEFAULT_HEIGHT ?? 480),
    defaultFrames: Number(process.env.WAN14B_DEFAULT_FRAMES ?? 17),
    defaultFps: Number(process.env.WAN14B_DEFAULT_FPS ?? 16),
    defaultSteps: Number(process.env.WAN14B_DEFAULT_STEPS ?? 20),
    defaultCfg: Number(process.env.WAN14B_DEFAULT_CFG ?? 4.0),
    defaultSampler: process.env.WAN14B_DEFAULT_SAMPLER ?? "euler",
    defaultScheduler: process.env.WAN14B_DEFAULT_SCHEDULER ?? "simple",
    defaultShift: Number(process.env.WAN14B_DEFAULT_SHIFT ?? 8.0),
    lightx2vEnabled: process.env.WAN14B_LIGHTX2V_ENABLED === "true",
};

import os from "node:os";
import type { ComfyUIClient } from "../comfyui/comfyui.client.js";
import type { ManagedModelId, MemorySnapshot } from "./audio.types.js";

export type LifecyclePhase = "idle" | "loading" | "running" | "unloading";

export interface ModelLifecycleState {
    loadedModel: ManagedModelId | null;
    phase: LifecyclePhase;
    activeJobId: string | null;
    lastTransitionAt: string;
    lastError: string | null;
    memory: MemorySnapshot | null;
}

type UnloadHandler = () => Promise<void>;

/**
 * Central model lifecycle manager that enforces strict sequential GPU usage.
 *
 * Guarantees:
 * - Only one model (video or audio) may be loaded/executing at a time.
 * - Incoming requests wait in a FIFO queue instead of racing on VRAM.
 * - Before switching models, the previous model's explicit unload handler is
 *   invoked and ComfyUI cleanup is verified via /system_stats (no blind sleep).
 */
export class ModelLifecycleManager {
    private loadedModel: ManagedModelId | null = null;
    private phase: LifecyclePhase = "idle";
    private activeJobId: string | null = null;
    private lastTransitionAt = new Date().toISOString();
    private lastError: string | null = null;
    private lastMemory: MemorySnapshot | null = null;
    private readonly unloadHandlers = new Map<ManagedModelId, UnloadHandler>();
    private lockChain: Promise<void> = Promise.resolve();

    constructor(
        private readonly comfyuiClient: ComfyUIClient,
        private readonly cleanupTimeoutMs: number,
        private readonly cleanupPollIntervalMs: number,
    ) {
        this.registerUnloadHandler("ltxv", async () => {
            await this.freeAndVerifyComfyUI();
        });
        this.registerUnloadHandler("wan22_ti2v_5b", async () => {
            await this.freeAndVerifyComfyUI();
        });
        this.registerUnloadHandler("wan22_14b_i2v", async () => {
            await this.freeAndVerifyComfyUI();
        });
        this.registerUnloadHandler("sdxl", async () => {
            await this.freeAndVerifyComfyUI();
        });
        this.registerUnloadHandler("sd15", async () => {
            await this.freeAndVerifyComfyUI();
        });
        this.registerUnloadHandler("flux_schnell", async () => {
            await this.freeAndVerifyComfyUI();
        });
    }

    registerUnloadHandler(modelId: ManagedModelId, handler: UnloadHandler): void {
        this.unloadHandlers.set(modelId, handler);
    }

    getState(): ModelLifecycleState {
        return {
            loadedModel: this.loadedModel,
            phase: this.phase,
            activeJobId: this.activeJobId,
            lastTransitionAt: this.lastTransitionAt,
            lastError: this.lastError,
            memory: this.lastMemory,
        };
    }

    async captureMemorySnapshot(): Promise<MemorySnapshot> {
        const systemRamTotalMb = Math.round(os.totalmem() / (1024 * 1024));
        const systemRamFreeMb = Math.round(os.freemem() / (1024 * 1024));

        let gpuName: string | null = null;
        let vramTotalMb: number | null = null;
        let vramFreeMb: number | null = null;
        let comfyuiReachable = false;

        try {
            const stats = await this.comfyuiClient.getSystemStats();
            comfyuiReachable = true;
            const device = stats.devices?.[0];
            if (device) {
                gpuName = typeof device.name === "string" ? device.name : null;
                vramTotalMb =
                    typeof device.vram_total === "number"
                        ? Math.round(device.vram_total / (1024 * 1024))
                        : null;
                vramFreeMb =
                    typeof device.vram_free === "number"
                        ? Math.round(device.vram_free / (1024 * 1024))
                        : null;
            }
        } catch {
            comfyuiReachable = false;
        }

        const snapshot: MemorySnapshot = {
            capturedAt: new Date().toISOString(),
            systemRamTotalMb,
            systemRamFreeMb,
            gpuName,
            vramTotalMb,
            vramFreeMb,
            comfyuiReachable,
        };
        this.lastMemory = snapshot;
        return snapshot;
    }

    /**
     * Ensures ComfyUI is reachable and running on an accelerated GPU device
     * (never silently falls back to CPU inference).
     */
    async assertComfyUIGpuReady(): Promise<MemorySnapshot> {
        const snap = await this.captureMemorySnapshot();
        if (!snap.comfyuiReachable) {
            throw new Error(
                "ComfyUI is not reachable at the configured URL. Start ComfyUI with ROCm GPU support before generating.",
            );
        }

        const isCpuOnly =
            !snap.gpuName ||
            snap.gpuName.toLowerCase().includes("cpu") ||
            snap.vramTotalMb === null ||
            snap.vramTotalMb <= 0;

        if (isCpuOnly) {
            throw new Error(
                `ComfyUI reported device "${snap.gpuName ?? "unknown"}" without usable GPU VRAM. Refusing silent CPU fallback.`,
            );
        }

        return snap;
    }

    async runExclusive<T>(
        modelId: ManagedModelId,
        jobId: string,
        fn: () => Promise<T>,
        options?: { unloadAfter?: boolean },
    ): Promise<T> {
        let releaseLock!: () => void;
        const previous = this.lockChain;
        this.lockChain = new Promise<void>((resolve) => {
            releaseLock = resolve;
        });

        await previous;

        try {
            if (this.loadedModel && this.loadedModel !== modelId) {
                await this.unloadCurrentModel();
            }

            this.phase = "loading";
            this.activeJobId = jobId;
            this.lastTransitionAt = new Date().toISOString();
            console.log(`[ModelLifecycle] Loading model "${modelId}" for job ${jobId}`);

            await this.captureMemorySnapshot();

            this.loadedModel = modelId;
            this.phase = "running";
            this.lastTransitionAt = new Date().toISOString();

            const result = await fn();
            this.lastError = null;
            return result;
        } catch (error) {
            this.lastError = error instanceof Error ? error.message : String(error);
            console.error(`[ModelLifecycle] Model "${modelId}" failed for job ${jobId}:`, this.lastError);
            throw error;
        } finally {
            const shouldUnload = options?.unloadAfter !== false;
            if (shouldUnload) {
                await this.unloadCurrentModel();
            } else {
                this.phase = "idle";
                this.activeJobId = null;
                this.lastTransitionAt = new Date().toISOString();
            }
            await this.captureMemorySnapshot();
            releaseLock();
        }
    }

    async unloadCurrentModel(): Promise<void> {
        const modelToUnload = this.loadedModel;
        if (!modelToUnload) {
            this.phase = "idle";
            this.activeJobId = null;
            return;
        }

        this.phase = "unloading";
        this.lastTransitionAt = new Date().toISOString();
        console.log(`[ModelLifecycle] Unloading model "${modelToUnload}"...`);

        const handler = this.unloadHandlers.get(modelToUnload);
        try {
            if (handler) {
                await handler();
            }
            console.log(`[ModelLifecycle] Model "${modelToUnload}" unloaded cleanly.`);
        } catch (error) {
            const msg = error instanceof Error ? error.message : String(error);
            this.lastError = `Unload failed for ${modelToUnload}: ${msg}`;
            console.warn(`[ModelLifecycle] ${this.lastError}`);
        } finally {
            this.loadedModel = null;
            this.activeJobId = null;
            this.phase = "idle";
            this.lastTransitionAt = new Date().toISOString();
        }
    }

    /**
     * Calls ComfyUI /free and waits until /system_stats confirms VRAM is released
     * (or reaches cleanupTimeoutMs), avoiding blind arbitrary sleep delays.
     */
    async freeAndVerifyComfyUI(): Promise<void> {
        const before = await this.captureMemorySnapshot();
        if (!before.comfyuiReachable) {
            console.log("[ModelLifecycle] ComfyUI is not running; skipping /free.");
            return;
        }

        await this.comfyuiClient.freeMemory();

        const startedAt = Date.now();
        let lastFreeMb = before.vramFreeMb;

        while (Date.now() - startedAt < this.cleanupTimeoutMs) {
            const snap = await this.captureMemorySnapshot();
            if (!snap.comfyuiReachable) {
                return;
            }

            const currentFreeMb = snap.vramFreeMb;
            const totalMb = snap.vramTotalMb;

            if (currentFreeMb !== null && totalMb !== null) {
                // Consider GPU memory settled if at least ~80% of VRAM is free
                // or free VRAM increased and stabilized across polls.
                if (currentFreeMb >= totalMb * 0.78) {
                    return;
                }
                if (
                    lastFreeMb !== null &&
                    currentFreeMb > before.vramFreeMb! + 256 &&
                    Math.abs(currentFreeMb - lastFreeMb) < 32
                ) {
                    return;
                }
            }

            lastFreeMb = currentFreeMb;
            await new Promise<void>((resolve) => {
                setTimeout(resolve, this.cleanupPollIntervalMs);
            });
        }

        console.warn(
            `[ModelLifecycle] ComfyUI /free verification timed out after ${this.cleanupTimeoutMs}ms.`,
        );
    }
}

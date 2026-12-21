import { audioConfig } from "../../config/audio.js";
import { comfyUIClient } from "../comfyui/comfyui.instance.js";
import { ACEStepAdapter } from "./acestep.adapter.js";
import { AudioMixerService } from "./audio-mixer.service.js";
import { KokoroAdapter } from "./kokoro.adapter.js";
import { MMAudioAdapter } from "./mmaudio.adapter.js";
import { ModelLifecycleManager } from "./model-lifecycle.manager.js";
import type {
    AudioGenerationAdapter,
    AudioTrackType,
    ManagedModelId,
} from "./audio.types.js";

export * from "./audio.types.js";
export * from "./audio-mixer.service.js";
export * from "./model-lifecycle.manager.js";
export * from "./mmaudio.adapter.js";
export * from "./kokoro.adapter.js";
export * from "./acestep.adapter.js";

export const modelLifecycleManager = new ModelLifecycleManager(
    comfyUIClient,
    audioConfig.cleanupTimeoutMs,
    audioConfig.cleanupPollIntervalMs,
);

export const audioMixerService = new AudioMixerService(
    audioConfig.ffmpegBin,
    audioConfig.ffprobeBin,
);

export const mmaudioAdapter = new MMAudioAdapter();
export const kokoroAdapter = new KokoroAdapter();
export const aceStepAdapter = new ACEStepAdapter();

export const audioAdapters = new Map<ManagedModelId, AudioGenerationAdapter>([
    [mmaudioAdapter.id, mmaudioAdapter],
    [kokoroAdapter.id, kokoroAdapter],
    [aceStepAdapter.id, aceStepAdapter],
]);

for (const adapter of audioAdapters.values()) {
    modelLifecycleManager.registerUnloadHandler(adapter.id, () => adapter.unload());
}

export function getAdapterForAudioType(
    audioType: AudioTrackType,
): AudioGenerationAdapter {
    for (const adapter of audioAdapters.values()) {
        if (adapter.supportedTypes.includes(audioType)) {
            return adapter;
        }
    }
    throw new Error(`No audio adapter registered for track type "${audioType}".`);
}

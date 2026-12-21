import type {
    FFLFWorkflowInput,
    I2VWorkflowInput,
    PreparedVideoWorkflow,
    VideoWorkflowAdapter,
} from "./workflow.types.js";

export type AnyVideoWorkflowAdapter =
    | VideoWorkflowAdapter<FFLFWorkflowInput>
    | VideoWorkflowAdapter<I2VWorkflowInput>;

export class VideoWorkflowRegistry {
    private readonly adapters = new Map<
        "fflf" | "i2v",
        AnyVideoWorkflowAdapter
    >();

    register(
        adapter: AnyVideoWorkflowAdapter,
    ): void {
        this.adapters.set(adapter.mode, adapter);
    }

    get(
        mode: "fflf",
    ): VideoWorkflowAdapter<FFLFWorkflowInput>;
    get(
        mode: "i2v",
    ): VideoWorkflowAdapter<I2VWorkflowInput>;
    get(
        mode: "fflf" | "i2v",
    ): AnyVideoWorkflowAdapter {
        const adapter = this.adapters.get(mode);

        if (!adapter) {
            throw new Error(
                `No video workflow adapter registered for mode "${mode}".`,
            );
        }

        return adapter;
    }

    has(
        mode: "fflf" | "i2v",
    ): boolean {
        return this.adapters.has(mode);
    }
}
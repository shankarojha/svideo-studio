import {
    assertNodeClass,
    getInput,
    getNode,
    loadWorkflow,
    serializeDurationState,
    serializeImageState,
    serializePromptState,
    setInput,
    validatePositiveInteger,
    validatePositiveNumber,
} from "./workflow.utils.js";

import type {
    FFLFWorkflowInput,
    PreparedVideoWorkflow,
    VideoWorkflowAdapter,
} from "./workflow.types.js";

const WORKFLOW_FILE =
    "minimax-h3-fflf-api.json";

const NODES = {
    video: "222",
    firstFrameLoader: "240",
    lastFrameLoader: "241",
    prompt: "239",
    duration: "238",
    resolution: "244",
    sampler: "225",
    output: "228",
} as const;

export class MiniMaxH3FFLFAdapter
    implements VideoWorkflowAdapter<FFLFWorkflowInput> {
    readonly mode = "fflf" as const;

    prepare(
        input: FFLFWorkflowInput,
    ): PreparedVideoWorkflow {
        this.validateInput(input);

        const workflow = loadWorkflow(
            WORKFLOW_FILE,
        );

        assertNodeClass(
            workflow,
            NODES.video,
            "MiniMaxH3ImageToVideo",
        );

        assertNodeClass(
            workflow,
            NODES.firstFrameLoader,
            "PixaromaLoadImageMini",
        );

        assertNodeClass(
            workflow,
            NODES.lastFrameLoader,
            "PixaromaLoadImageMini",
        );

        assertNodeClass(
            workflow,
            NODES.prompt,
            "PixaromaPrompt",
        );

        assertNodeClass(
            workflow,
            NODES.duration,
            "PixaromaDuration",
        );

        assertNodeClass(
            workflow,
            NODES.sampler,
            "KSampler",
        );

        assertNodeClass(
            workflow,
            NODES.output,
            "PixaromaSaveMp4",
        );

        this.setFirstFrame(
            workflow,
            input,
        );

        this.setLastFrame(
            workflow,
            input,
        );

        this.setPrompt(
            workflow,
            input.prompt,
        );

        this.setDuration(
            workflow,
            input,
        );

        this.setSeed(
            workflow,
            input.seed,
        );

        this.setFps(
            workflow,
            input.fps,
        );

        this.setDimensions(
            workflow,
            input.width,
            input.height,
        );

        return {
            mode: this.mode,
            workflow,
            request: {
                prompt: workflow as Record<string, unknown>,
            },
        };
    }

    private validateInput(
        input: FFLFWorkflowInput,
    ): void {
        validatePositiveInteger(
            input.width,
            "width",
        );

        validatePositiveInteger(
            input.height,
            "height",
        );

        validatePositiveInteger(
            input.fps,
            "fps",
        );

        validatePositiveNumber(
            input.durationSeconds,
            "durationSeconds",
        );
    }

    private setFirstFrame(
        workflow: ReturnType<typeof loadWorkflow>,
        input: FFLFWorkflowInput,
    ): void {
        const node = getNode(
            workflow,
            NODES.firstFrameLoader,
        );

        node.inputs.image =
            input.firstFrame.filename;

        node.inputs.LoadImageMiniState =
            serializeImageState(
                node.inputs.LoadImageMiniState,
                input.firstFrame,
            );
    }

    private setLastFrame(
        workflow: ReturnType<typeof loadWorkflow>,
        input: FFLFWorkflowInput,
    ): void {
        const node = getNode(
            workflow,
            NODES.lastFrameLoader,
        );

        node.inputs.image =
            input.targetLastFrame.filename;

        if ("LoadImageMiniState" in node.inputs) {
            node.inputs.LoadImageMiniState =
                serializeImageState(
                    node.inputs.LoadImageMiniState,
                    input.targetLastFrame,
                );
        }
    }

    private setPrompt(
        workflow: ReturnType<typeof loadWorkflow>,
        prompt: string,
    ): void {
        const existingState = getInput(
            workflow,
            NODES.prompt,
            "PromptState",
        );

        setInput(
            workflow,
            NODES.prompt,
            "PromptState",
            serializePromptState(
                existingState,
                prompt,
            ),
        );
    }

    private setDuration(
        workflow: ReturnType<typeof loadWorkflow>,
        input: FFLFWorkflowInput,
    ): void {
        const existingState = getInput(
            workflow,
            NODES.duration,
            "DurationState",
        );

        setInput(
            workflow,
            NODES.duration,
            "DurationState",
            serializeDurationState(
                existingState,
                input.durationSeconds,
                input.fps,
            ),
        );
    }

    private setSeed(
        workflow: ReturnType<typeof loadWorkflow>,
        seed: number | undefined,
    ): void {
        if (seed === undefined) {
            return;
        }

        setInput(
            workflow,
            NODES.sampler,
            "seed",
            seed,
        );
    }

    private setFps(
        workflow: ReturnType<typeof loadWorkflow>,
        fps: number,
    ): void {
        setInput(
            workflow,
            NODES.output,
            "fps",
            fps,
        );
    }

    private setDimensions(
        workflow: ReturnType<typeof loadWorkflow>,
        width: number,
        height: number,
    ): void {
        const node = getNode(
            workflow,
            NODES.resolution,
        );

        if (node.class_type !== "PixaromaSizes") {
            throw new Error(
                `FFLF resolution node "${NODES.resolution}" is expected to be PixaromaSizes.`,
            );
        }

        const existingState =
            node.inputs.SizesState;

        if (typeof existingState !== "string") {
            throw new Error(
                `FFLF resolution node "${NODES.resolution}" does not contain a valid SizesState.`,
            );
        }

        let state: Record<string, unknown>;

        try {
            const parsed = JSON.parse(existingState);

            if (
                typeof parsed !== "object" ||
                parsed === null ||
                Array.isArray(parsed)
            ) {
                throw new Error("Invalid SizesState structure.");
            }

            state = parsed as Record<string, unknown>;
        } catch {
            throw new Error(
                `Unable to parse SizesState from FFLF resolution node "${NODES.resolution}".`,
            );
        }

        const sizes = Array.isArray(state.sizes)
            ? state.sizes
            : [];

        const requestedWidth = Math.round(width);
        const requestedHeight = Math.round(height);

        /*
         * Preserve the workflow's available size list.
         *
         * If the requested dimensions already exist,
         * select them directly.
         *
         * Otherwise append the requested dimensions
         * so the workflow can use the user-defined
         * resolution.
         */
        let selectedIndex = sizes.findIndex(
            (size) =>
                Array.isArray(size) &&
                size.length >= 2 &&
                Number(size[0]) === requestedWidth &&
                Number(size[1]) === requestedHeight,
        );

        if (selectedIndex === -1) {
            sizes.push([
                requestedWidth,
                requestedHeight,
            ]);

            selectedIndex = sizes.length - 1;
        }

        state.sizes = sizes;
        state.selected = selectedIndex;
        state.w = requestedWidth;
        state.h = requestedHeight;

        state.orientation =
            requestedHeight >= requestedWidth
                ? "portrait"
                : "landscape";

        node.inputs.SizesState =
            JSON.stringify(state);
    }
}
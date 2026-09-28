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
    I2VWorkflowInput,
    PreparedVideoWorkflow,
    VideoWorkflowAdapter,
} from "./workflow.types.js";

const WORKFLOW_FILE =
    "minimax-h3-i2v-api.json";

const NODES = {
    video: "222",
    firstFrameLoader: "236",
    resolution: "237",
    duration: "238",
    prompt: "239",
    sampler: "225",
    output: "228",
} as const;

export class MiniMaxH3I2VAdapter
    implements VideoWorkflowAdapter<I2VWorkflowInput> {
    readonly mode = "i2v" as const;

    prepare(
        input: I2VWorkflowInput,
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
            NODES.resolution,
            "PixaromaLongestSide",
        );

        assertNodeClass(
            workflow,
            NODES.duration,
            "PixaromaDuration",
        );

        assertNodeClass(
            workflow,
            NODES.prompt,
            "PixaromaPrompt",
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

        this.setResolution(
            workflow,
            input.width,
            input.height,
        );

        this.setDuration(
            workflow,
            input,
        );

        this.setPrompt(
            workflow,
            input.prompt,
        );

        this.setSeed(
            workflow,
            input.seed,
        );

        this.setFps(
            workflow,
            input.fps,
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
        input: I2VWorkflowInput,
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
        input: I2VWorkflowInput,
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

    private setResolution(
        workflow: ReturnType<typeof loadWorkflow>,
        width: number,
        height: number,
    ): void {
        const node = getNode(
            workflow,
            NODES.resolution,
        );

        const longestSide =
            Math.max(width, height);

        const gcd = this.gcd(width, height);

        const ratioWidth = width / gcd;
        const ratioHeight = height / gcd;

        const ratio =
            `${ratioWidth}:${ratioHeight}`;

        const existingState =
            node.inputs.LongestSideState;

        let state: Record<string, unknown> = {
            size: longestSide,
            ratio,
            step: 32,
            anchor: "center",
            allow_upscale: true,
            resample: "auto",
        };

        if (typeof existingState === "string") {
            try {
                const parsed =
                    JSON.parse(existingState);

                if (
                    typeof parsed === "object" &&
                    parsed !== null &&
                    !Array.isArray(parsed)
                ) {
                    state = {
                        ...parsed,
                        size: longestSide,
                        ratio,
                    };
                }
            } catch {
                // Keep the default structure above.
            }
        }

        node.inputs.LongestSideState =
            JSON.stringify(state);
    }

    private setDuration(
        workflow: ReturnType<typeof loadWorkflow>,
        input: I2VWorkflowInput,
    ): void {
        const existingState =
            getInput(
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

    private setPrompt(
        workflow: ReturnType<typeof loadWorkflow>,
        prompt: string,
    ): void {
        const existingState =
            getInput(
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

    private gcd(
        a: number,
        b: number,
    ): number {
        let x = Math.abs(a);
        let y = Math.abs(b);

        while (y !== 0) {
            const remainder = x % y;
            x = y;
            y = remainder;
        }

        return x;
    }
}
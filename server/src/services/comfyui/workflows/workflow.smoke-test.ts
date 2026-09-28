import {
    MiniMaxH3FFLFAdapter,
    MiniMaxH3I2VAdapter,
} from "./index.js";

type WorkflowNode = {
    inputs: Record<string, unknown>;
    class_type?: string;
};

function node(
    workflow: Record<string, unknown>,
    id: string,
): WorkflowNode {
    const value = workflow[id];

    if (
        typeof value !== "object" ||
        value === null ||
        !("inputs" in value)
    ) {
        throw new Error(
            `Workflow node "${id}" does not have the expected inputs object.`,
        );
    }

    return value as WorkflowNode;
}

const fflfAdapter = new MiniMaxH3FFLFAdapter();

const i2vAdapter = new MiniMaxH3I2VAdapter();

const fflf = fflfAdapter.prepare({
    mode: "fflf",

    prompt: "TEST FFLF PROMPT",

    firstFrame: {
        filename: "test-first.png",
        type: "input",
    },

    targetLastFrame: {
        filename: "test-last.png",
        type: "input",
    },

    width: 768,
    height: 1344,
    fps: 20,
    durationSeconds: 3,
    seed: 123456789,
});

const i2v = i2vAdapter.prepare({
    mode: "i2v",

    prompt: "TEST I2V PROMPT",

    firstFrame: {
        filename: "test-first.png",
        type: "input",
    },

    width: 768,
    height: 1344,
    fps: 24,
    durationSeconds: 3,
    seed: 987654321,
});

const fflfFirst = node(fflf.workflow, "240");
const fflfLast = node(fflf.workflow, "241");
const fflfPrompt = node(fflf.workflow, "239");
const fflfDuration = node(fflf.workflow, "238");
const fflfResolution = node(fflf.workflow, "244");
const fflfSampler = node(fflf.workflow, "225");
const fflfOutput = node(fflf.workflow, "228");

const i2vFirst = node(i2v.workflow, "236");
const i2vPrompt = node(i2v.workflow, "239");
const i2vDuration = node(i2v.workflow, "238");
const i2vResolution = node(i2v.workflow, "237");
const i2vSampler = node(i2v.workflow, "225");
const i2vOutput = node(i2v.workflow, "228");

console.log("\n=== FFLF VALUES ===");

console.log(
    "First frame:",
    fflfFirst.inputs.image,
);

console.log(
    "Last frame:",
    fflfLast.inputs.image,
);

console.log(
    "Prompt state:",
    fflfPrompt.inputs.PromptState,
);

console.log(
    "Duration state:",
    fflfDuration.inputs.DurationState,
);

console.log(
    "Resolution state:",
    fflfResolution.inputs.SizesState,
);

console.log(
    "Seed:",
    fflfSampler.inputs.seed,
);

console.log(
    "FPS:",
    fflfOutput.inputs.fps,
);

console.log("\n=== I2V VALUES ===");

console.log(
    "First frame:",
    i2vFirst.inputs.image,
);

console.log(
    "Prompt state:",
    i2vPrompt.inputs.PromptState,
);

console.log(
    "Duration state:",
    i2vDuration.inputs.DurationState,
);

console.log(
    "Resolution state:",
    i2vResolution.inputs.LongestSideState,
);

console.log(
    "Seed:",
    i2vSampler.inputs.seed,
);

console.log(
    "FPS:",
    i2vOutput.inputs.fps,
);

console.log("\n=== VALIDATION COMPLETE ===");
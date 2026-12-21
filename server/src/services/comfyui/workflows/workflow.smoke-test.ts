import {
    LTXV2BDistilledFFLFAdapter,
    LTXV2BDistilledI2VAdapter,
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

const fflfAdapter = new LTXV2BDistilledFFLFAdapter();
const i2vAdapter = new LTXV2BDistilledI2VAdapter();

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
    width: 480,
    height: 864,
    fps: 24,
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
    width: 480,
    height: 864,
    fps: 24,
    durationSeconds: 3,
    seed: 987654321,
});

console.log("\n=== LTXV FFLF VALUES ===");
console.log("Checkpoint:", node(fflf.workflow, "1").inputs.ckpt_name);
console.log("CLIP:", node(fflf.workflow, "2").inputs.clip_name);
console.log("First frame:", node(fflf.workflow, "5").inputs.image);
console.log("Last frame:", node(fflf.workflow, "12").inputs.image);
console.log("Prompt:", node(fflf.workflow, "3").inputs.text);
console.log("Dimensions:", node(fflf.workflow, "8").inputs.width, "x", node(fflf.workflow, "8").inputs.height);
console.log("Length (frames):", node(fflf.workflow, "8").inputs.length);
console.log("Seed:", node(fflf.workflow, "9").inputs.noise_seed);
console.log("Sigmas:", node(fflf.workflow, "17").inputs.sigmas);
console.log("FPS:", node(fflf.workflow, "11").inputs.fps);

console.log("\n=== LTXV I2V VALUES ===");
console.log("Checkpoint:", node(i2v.workflow, "1").inputs.ckpt_name);
console.log("CLIP:", node(i2v.workflow, "2").inputs.clip_name);
console.log("First frame:", node(i2v.workflow, "5").inputs.image);
console.log("Prompt:", node(i2v.workflow, "3").inputs.text);
console.log("Dimensions:", node(i2v.workflow, "8").inputs.width, "x", node(i2v.workflow, "8").inputs.height);
console.log("Length (frames):", node(i2v.workflow, "8").inputs.length);
console.log("Seed:", node(i2v.workflow, "9").inputs.noise_seed);
console.log("Sigmas:", node(i2v.workflow, "17").inputs.sigmas);
console.log("FPS:", node(i2v.workflow, "11").inputs.fps);

console.log("\n=== VALIDATION COMPLETE ===");

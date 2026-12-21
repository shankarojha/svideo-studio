import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
    ComfyUIError,
} from "../comfyui.types.js";

import type {
    WorkflowImageReference,
} from "./workflow.types.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export type ComfyUIWorkflowNode = {
    inputs: Record<string, unknown>;
    class_type: string;
    _meta?: Record<string, unknown>;
};

export type ComfyUIWorkflow = Record<
    string,
    ComfyUIWorkflowNode
>;

export function loadWorkflow(
    filename: string,
): ComfyUIWorkflow {
    const workflowPath = path.resolve(
        __dirname,
        "assets",
        filename,
    );

    if (!fs.existsSync(workflowPath)) {
        throw new ComfyUIError(
            `Workflow file does not exist: ${workflowPath}`,
        );
    }

    const raw = fs.readFileSync(
        workflowPath,
        "utf8",
    );

    let parsed: unknown;

    try {
        parsed = JSON.parse(raw);
    } catch (error) {
        throw new ComfyUIError(
            `Invalid workflow JSON: ${filename}`,
            {
                responseBody: error,
            },
        );
    }

    if (
        typeof parsed !== "object" ||
        parsed === null ||
        Array.isArray(parsed)
    ) {
        throw new ComfyUIError(
            `Workflow must be an API-format object: ${filename}`,
        );
    }

    return structuredClone(
        parsed as ComfyUIWorkflow,
    );
}

export function getNode(
    workflow: ComfyUIWorkflow,
    nodeId: string,
): ComfyUIWorkflowNode {
    const node = workflow[nodeId];

    if (!node) {
        throw new ComfyUIError(
            `Required ComfyUI workflow node "${nodeId}" was not found.`,
        );
    }

    return node;
}

export function assertNodeClass(
    workflow: ComfyUIWorkflow,
    nodeId: string,
    expectedClass: string,
): ComfyUIWorkflowNode {
    const node = getNode(workflow, nodeId);

    if (node.class_type !== expectedClass) {
        throw new ComfyUIError(
            `Workflow node "${nodeId}" has class "${node.class_type}", expected "${expectedClass}".`,
        );
    }

    return node;
}

export function setInput(
    workflow: ComfyUIWorkflow,
    nodeId: string,
    inputName: string,
    value: unknown,
): void {
    const node = getNode(workflow, nodeId);

    node.inputs[inputName] = value;
}

export function getInput(
    workflow: ComfyUIWorkflow,
    nodeId: string,
    inputName: string,
): unknown {
    return getNode(workflow, nodeId).inputs[inputName];
}

export function serializePromptState(
    existingState: unknown,
    text: string,
): string {
    let state: Record<string, unknown> = {
        text,
        order: "mine",
        sep: ", ",
    };

    if (typeof existingState === "string") {
        try {
            const parsed = JSON.parse(existingState);

            if (
                typeof parsed === "object" &&
                parsed !== null &&
                !Array.isArray(parsed)
            ) {
                state = {
                    ...parsed,
                    text,
                };
            }
        } catch {
            // Preserve the known Pixaroma structure if the
            // template state cannot be parsed.
        }
    }

    return JSON.stringify(state);
}

export function serializeDurationState(
    existingState: unknown,
    durationSeconds: number,
    fps: number,
): string {
    let state: Record<string, unknown> = {
        seconds: durationSeconds,
        fps,
        step: 17,
        plus: 5,
        minFrames: 5,
        mode: "recipe",
        formula: "",
    };

    if (typeof existingState === "string") {
        try {
            const parsed = JSON.parse(existingState);

            if (
                typeof parsed === "object" &&
                parsed !== null &&
                !Array.isArray(parsed)
            ) {
                state = {
                    ...parsed,
                    seconds: durationSeconds,
                    fps,
                };
            }
        } catch {
            // Fall back to the known structure.
        }
    }

    return JSON.stringify(state);
}

export function serializeImageState(
    existingState: unknown,
    image: WorkflowImageReference,
): string {
    let state: Record<string, unknown> = {};

    if (typeof existingState === "string") {
        try {
            const parsed = JSON.parse(existingState);

            if (
                typeof parsed === "object" &&
                parsed !== null &&
                !Array.isArray(parsed)
            ) {
                state = {
                    ...parsed,
                };
            }
        } catch {
            // Use the existing workflow-compatible defaults below.
        }
    }

    return JSON.stringify({
        ...state,
        orig_name: image.filename,
    });
}

export function validatePositiveInteger(
    value: number,
    fieldName: string,
): void {
    if (!Number.isInteger(value) || value <= 0) {
        throw new ComfyUIError(
            `${fieldName} must be a positive integer.`,
        );
    }
}

export function validatePositiveNumber(
    value: number,
    fieldName: string,
): void {
    if (!Number.isFinite(value) || value <= 0) {
        throw new ComfyUIError(
            `${fieldName} must be greater than zero.`,
        );
    }
}
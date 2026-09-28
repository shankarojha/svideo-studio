import {
    VideoWorkflowRegistry,
} from "./video-workflow.adapter.js";

import {
    MiniMaxH3FFLFAdapter,
} from "./minimax-h3-fflf.adapter.js";

import {
    MiniMaxH3I2VAdapter,
} from "./minimax-h3-i2v.adapter.js";

export * from "./workflow.types.js";
export * from "./workflow.utils.js";
export * from "./video-workflow.adapter.js";
export * from "./minimax-h3-fflf.adapter.js";
export * from "./minimax-h3-i2v.adapter.js";

export const videoWorkflowRegistry =
    new VideoWorkflowRegistry();

videoWorkflowRegistry.register(
    new MiniMaxH3FFLFAdapter(),
);

videoWorkflowRegistry.register(
    new MiniMaxH3I2VAdapter(),
);
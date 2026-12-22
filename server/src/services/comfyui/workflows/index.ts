import {
    VideoWorkflowRegistry,
} from "./video-workflow.adapter.js";

import {
    LTXV2BDistilledFFLFAdapter,
} from "./ltxv-2b-distilled-fflf.adapter.js";

import {
    LTXV2BDistilledI2VAdapter,
} from "./ltxv-2b-distilled-i2v.adapter.js";

export * from "./workflow.types.js";
export * from "./workflow.utils.js";
export * from "./video-workflow.adapter.js";
export * from "./ltxv-2b-distilled-fflf.adapter.js";
export * from "./ltxv-2b-distilled-i2v.adapter.js";
export * from "./wan22-ti2v-5b.adapter.js";
export * from "./wan22-14b-i2v.adapter.js";

export const videoWorkflowRegistry =
    new VideoWorkflowRegistry();

videoWorkflowRegistry.register(
    new LTXV2BDistilledFFLFAdapter(),
);

videoWorkflowRegistry.register(
    new LTXV2BDistilledI2VAdapter(),
);

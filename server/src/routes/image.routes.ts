import { Router } from "express";

import { validate } from "../middlewares/validation.middleware.js";
import {
    activateFrameGenerationController,
    cancelImageGenerationController,
    deriveFramePromptsController,
    generateFrameImageController,
    getImageStatusController,
    getShotImageOverviewController,
    runSequentialPipelineController,
    serveImageMediaController,
    updateShotImageConfigController,
    uploadReplacementFrameController,
} from "../controllers/image.controller.js";
import {
    activateFrameGenerationSchema,
    deriveFramePromptsSchema,
    generateFrameImageSchema,
    imageGenerationIdParamSchema,
    imageShotIdParamSchema,
    runSequentialPipelineSchema,
    updateShotImageConfigSchema,
    uploadReplacementFrameSchema,
} from "../validators/image.validator.js";

const router = Router();

router.get("/status", getImageStatusController);
router.get("/media", serveImageMediaController);

router.get(
    "/shots/:shotId",
    validate(imageShotIdParamSchema, "params"),
    getShotImageOverviewController,
);

router.patch(
    "/shots/:shotId/config",
    validate(imageShotIdParamSchema, "params"),
    validate(updateShotImageConfigSchema, "body"),
    updateShotImageConfigController,
);

router.post(
    "/shots/:shotId/derive-prompts",
    validate(imageShotIdParamSchema, "params"),
    validate(deriveFramePromptsSchema, "body"),
    deriveFramePromptsController,
);

router.post(
    "/shots/:shotId/generate",
    validate(imageShotIdParamSchema, "params"),
    validate(generateFrameImageSchema, "body"),
    generateFrameImageController,
);

router.post(
    "/shots/:shotId/upload",
    validate(imageShotIdParamSchema, "params"),
    validate(uploadReplacementFrameSchema, "body"),
    uploadReplacementFrameController,
);

router.post(
    "/shots/:shotId/activate",
    validate(imageShotIdParamSchema, "params"),
    validate(activateFrameGenerationSchema, "body"),
    activateFrameGenerationController,
);

router.post(
    "/shots/:shotId/run-pipeline",
    validate(imageShotIdParamSchema, "params"),
    validate(runSequentialPipelineSchema, "body"),
    runSequentialPipelineController,
);

router.post(
    "/generations/:generationId/cancel",
    validate(imageGenerationIdParamSchema, "params"),
    cancelImageGenerationController,
);

export default router;

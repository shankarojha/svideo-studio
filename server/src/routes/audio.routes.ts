import { Router } from "express";

import { validate } from "../middlewares/validation.middleware.js";
import {
    cancelAudioGenerationController,
    generateAudioController,
    generateShotSubtitlesController,
    getAudioStatusController,
    getAudioVoicesController,
    getShotAudioOverviewController,
    mixShotAudioController,
    muxShotAudioController,
    runAudioPipelineController,
    serveAudioMediaController,
    updateShotAudioConfigController,
} from "../controllers/audio.controller.js";
import {
    generateAudioSchema,
    generateSubtitlesSchema,
    generationIdParamSchema,
    mixAudioSchema,
    muxAudioSchema,
    runAudioPipelineSchema,
    shotIdParamSchema,
    updateShotAudioConfigSchema,
} from "../validators/audio.validator.js";

const router = Router();

router.get("/status", getAudioStatusController);
router.get("/voices", getAudioVoicesController);
router.get("/media", serveAudioMediaController);

router.get(
    "/shots/:shotId",
    validate(shotIdParamSchema, "params"),
    getShotAudioOverviewController,
);

router.patch(
    "/shots/:shotId/config",
    validate(shotIdParamSchema, "params"),
    validate(updateShotAudioConfigSchema, "body"),
    updateShotAudioConfigController,
);

router.post(
    "/shots/:shotId/generate",
    validate(shotIdParamSchema, "params"),
    validate(generateAudioSchema, "body"),
    generateAudioController,
);

router.post(
    "/shots/:shotId/pipeline",
    validate(shotIdParamSchema, "params"),
    validate(runAudioPipelineSchema, "body"),
    runAudioPipelineController,
);

router.post(
    "/shots/:shotId/mix",
    validate(shotIdParamSchema, "params"),
    validate(mixAudioSchema, "body"),
    mixShotAudioController,
);

router.post(
    "/shots/:shotId/subtitles",
    validate(shotIdParamSchema, "params"),
    validate(generateSubtitlesSchema, "body"),
    generateShotSubtitlesController,
);

router.post(
    "/shots/:shotId/mux",
    validate(shotIdParamSchema, "params"),
    validate(muxAudioSchema, "body"),
    muxShotAudioController,
);

router.post(
    "/generations/:generationId/cancel",
    validate(generationIdParamSchema, "params"),
    cancelAudioGenerationController,
);

export default router;

import { Router } from 'express';

import {
    createVideoGenerationController,
    generateShotVideoController,
    getVideoGenerationByIdController,
    getVideoGenerationsByShotController,
    getVideoStatusController,
    serveVideoMediaController,
    updateVideoGenerationController,
} from '../controllers/video-generation.controller.js';

import { validate } from '../middlewares/validation.middleware.js';

import {
    createVideoGenerationSchema,
    generationIdSchema,
    runShotVideoSchema,
    shotIdSchema,
    updateVideoGenerationSchema,
} from '../validators/video-generation.validator.js';


const router = Router();


router.get('/status', getVideoStatusController);

router.get('/media', serveVideoMediaController);

router.post(
    '/',
    validate(createVideoGenerationSchema, 'body'),
    createVideoGenerationController,
);

router.post(
    '/shots/:shotId/generate',
    validate(shotIdSchema, 'params'),
    validate(runShotVideoSchema, 'body'),
    generateShotVideoController,
);


router.get(
    '/shot/:shotId',
    validate(shotIdSchema, 'params'),
    getVideoGenerationsByShotController,
);


router.get(
    '/:generationId',
    validate(generationIdSchema, 'params'),
    getVideoGenerationByIdController,
);


router.patch(
    '/:generationId',
    validate(generationIdSchema, 'params'),
    validate(updateVideoGenerationSchema, 'body'),
    updateVideoGenerationController,
);


export default router;
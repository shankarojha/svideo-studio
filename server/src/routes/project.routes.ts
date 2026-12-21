import { Router } from 'express';
import {
  createProjectController,
  getProjectsController,
  getProjectByIdController,
  updateProjectController,
} from '../controllers/project.controller.js';
import { validate } from '../middlewares/validation.middleware.js';
import {
  createProjectSchema,
  projectIdSchema,
  updateProjectSchema,
} from '../validators/project.validator.js';

const router = Router();

router.post('/', validate(createProjectSchema, 'body'), createProjectController);
router.get('/', getProjectsController)
router.get('/:projectId', validate(projectIdSchema, 'params'), getProjectByIdController);
router.patch(
  '/:projectId',
  validate(projectIdSchema, 'params'),
  validate(updateProjectSchema, 'body'),
  updateProjectController,
);

export default router;

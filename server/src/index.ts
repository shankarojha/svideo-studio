import express from 'express';
import cors from 'cors';
import 'dotenv/config';
import healthRoutes from "./routes/health.routes.js";
import projectRoutes from './routes/project.routes.js';
import { errorMiddleware } from './middlewares/error.middleware.js';
import shotRouter from './routes/shot.routes.js';
import videoGenerationRouter from './routes/video-generation.routes.js';
import audioRouter from './routes/audio.routes.js';
import imageRouter from './routes/image.routes.js';

const app = express();
const PORT = process.env.PORT || 4000;

app.use(cors());
app.use(express.json({ limit: '25mb' }));

app.use('/api/health', healthRoutes)
app.use('/api/projects', projectRoutes);
app.use('/api/shots', shotRouter);
app.use(
  '/api/video-generations',
  videoGenerationRouter,
);
app.use('/api/audio', audioRouter);
app.use('/api/images', imageRouter);

app.use(errorMiddleware);

app.listen(PORT, () => {
  console.log(`SVideo Studio server running on http://localhost:${PORT}`);
});
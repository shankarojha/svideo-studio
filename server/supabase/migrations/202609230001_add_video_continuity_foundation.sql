-- ============================================================
-- SVideo Studio
-- Migration: Video Continuity Foundation
-- Migration ID: 202609230001
--
-- Purpose:
--   Persist FFLF/I2V settings and the distinct frame artifacts used by
--   future video-generation orchestration. This migration is additive and
--   intentionally does not backfill or reinterpret historical frame paths.
-- ============================================================


-- ============================================================
-- 1. PROJECT VIDEO DEFAULTS
-- ============================================================

ALTER TABLE public.projects
    ADD COLUMN IF NOT EXISTS default_video_mode TEXT NOT NULL DEFAULT 'fflf',
    ADD COLUMN IF NOT EXISTS default_width INTEGER,
    ADD COLUMN IF NOT EXISTS default_height INTEGER,
    ADD COLUMN IF NOT EXISTS default_fps INTEGER,
    ADD COLUMN IF NOT EXISTS default_duration_seconds NUMERIC,
    ADD COLUMN IF NOT EXISTS initial_reference_asset_id UUID;


-- ============================================================
-- 2. SHOT VIDEO OVERRIDES
-- ============================================================

ALTER TABLE public.shots
    ADD COLUMN IF NOT EXISTS video_mode TEXT,
    ADD COLUMN IF NOT EXISTS width INTEGER,
    ADD COLUMN IF NOT EXISTS height INTEGER,
    ADD COLUMN IF NOT EXISTS fps INTEGER;


-- ============================================================
-- 3. IMAGE GENERATIONS FOR FFLF TARGET LAST FRAMES
-- ============================================================

CREATE TABLE IF NOT EXISTS public.image_generations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    shot_id UUID NOT NULL,
    prompt TEXT NOT NULL,
    negative_prompt TEXT,
    input_image_path TEXT,
    output_image_path TEXT,
    model_name TEXT,
    workflow_path TEXT,
    seed BIGINT,
    width INTEGER,
    height INTEGER,
    status TEXT NOT NULL DEFAULT 'queued',
    comfyui_job_id TEXT,
    generation_time_ms INTEGER,
    error_message TEXT,
    started_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT image_generations_shot_id_fkey
        FOREIGN KEY (shot_id)
        REFERENCES public.shots(id)
        ON DELETE CASCADE,
    CONSTRAINT image_generations_status_check
        CHECK (status IN ('queued', 'running', 'completed', 'failed', 'cancelled')),
    CONSTRAINT image_generations_width_check
        CHECK (width IS NULL OR width > 0),
    CONSTRAINT image_generations_height_check
        CHECK (height IS NULL OR height > 0),
    CONSTRAINT image_generations_generation_time_ms_check
        CHECK (generation_time_ms IS NULL OR generation_time_ms >= 0)
);


-- ============================================================
-- 4. VIDEO GENERATION CONTINUITY FIELDS
-- ============================================================

ALTER TABLE public.video_generations
    ADD COLUMN IF NOT EXISTS generation_mode TEXT NOT NULL DEFAULT 'fflf',
    ADD COLUMN IF NOT EXISTS first_frame_path TEXT,
    ADD COLUMN IF NOT EXISTS target_last_frame_path TEXT,
    ADD COLUMN IF NOT EXISTS actual_last_frame_path TEXT,
    ADD COLUMN IF NOT EXISTS width INTEGER,
    ADD COLUMN IF NOT EXISTS height INTEGER,
    ADD COLUMN IF NOT EXISTS fps INTEGER,
    ADD COLUMN IF NOT EXISTS duration_seconds NUMERIC,
    ADD COLUMN IF NOT EXISTS target_last_frame_generation_id UUID;


-- ============================================================
-- 5. FOREIGN KEYS AND CHECK CONSTRAINTS
-- ============================================================

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'projects_initial_reference_asset_id_fkey'
    ) THEN
        ALTER TABLE public.projects
            ADD CONSTRAINT projects_initial_reference_asset_id_fkey
            FOREIGN KEY (initial_reference_asset_id)
            REFERENCES public.reference_assets(id)
            ON DELETE SET NULL;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'projects_default_video_mode_check'
    ) THEN
        ALTER TABLE public.projects
            ADD CONSTRAINT projects_default_video_mode_check
            CHECK (default_video_mode IN ('fflf', 'i2v'));
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'projects_default_width_check'
    ) THEN
        ALTER TABLE public.projects
            ADD CONSTRAINT projects_default_width_check
            CHECK (default_width IS NULL OR default_width > 0);
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'projects_default_height_check'
    ) THEN
        ALTER TABLE public.projects
            ADD CONSTRAINT projects_default_height_check
            CHECK (default_height IS NULL OR default_height > 0);
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'projects_default_fps_check'
    ) THEN
        ALTER TABLE public.projects
            ADD CONSTRAINT projects_default_fps_check
            CHECK (default_fps IS NULL OR default_fps > 0);
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'projects_default_duration_seconds_check'
    ) THEN
        ALTER TABLE public.projects
            ADD CONSTRAINT projects_default_duration_seconds_check
            CHECK (default_duration_seconds IS NULL OR default_duration_seconds > 0);
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'shots_video_mode_check'
    ) THEN
        ALTER TABLE public.shots
            ADD CONSTRAINT shots_video_mode_check
            CHECK (video_mode IS NULL OR video_mode IN ('fflf', 'i2v'));
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'shots_width_check'
    ) THEN
        ALTER TABLE public.shots
            ADD CONSTRAINT shots_width_check
            CHECK (width IS NULL OR width > 0);
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'shots_height_check'
    ) THEN
        ALTER TABLE public.shots
            ADD CONSTRAINT shots_height_check
            CHECK (height IS NULL OR height > 0);
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'shots_fps_check'
    ) THEN
        ALTER TABLE public.shots
            ADD CONSTRAINT shots_fps_check
            CHECK (fps IS NULL OR fps > 0);
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'video_generations_target_last_frame_generation_id_fkey'
    ) THEN
        ALTER TABLE public.video_generations
            ADD CONSTRAINT video_generations_target_last_frame_generation_id_fkey
            FOREIGN KEY (target_last_frame_generation_id)
            REFERENCES public.image_generations(id)
            ON DELETE SET NULL;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'video_generations_generation_mode_check'
    ) THEN
        ALTER TABLE public.video_generations
            ADD CONSTRAINT video_generations_generation_mode_check
            CHECK (generation_mode IN ('fflf', 'i2v'));
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'video_generations_width_check'
    ) THEN
        ALTER TABLE public.video_generations
            ADD CONSTRAINT video_generations_width_check
            CHECK (width IS NULL OR width > 0);
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'video_generations_height_check'
    ) THEN
        ALTER TABLE public.video_generations
            ADD CONSTRAINT video_generations_height_check
            CHECK (height IS NULL OR height > 0);
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'video_generations_fps_check'
    ) THEN
        ALTER TABLE public.video_generations
            ADD CONSTRAINT video_generations_fps_check
            CHECK (fps IS NULL OR fps > 0);
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'video_generations_duration_seconds_check'
    ) THEN
        ALTER TABLE public.video_generations
            ADD CONSTRAINT video_generations_duration_seconds_check
            CHECK (duration_seconds IS NULL OR duration_seconds > 0);
    END IF;
END
$$;


-- ============================================================
-- 6. INDEXES
-- ============================================================

CREATE INDEX IF NOT EXISTS projects_initial_reference_asset_id_idx
    ON public.projects (initial_reference_asset_id);

CREATE INDEX IF NOT EXISTS image_generations_shot_id_idx
    ON public.image_generations (shot_id);

CREATE INDEX IF NOT EXISTS image_generations_status_idx
    ON public.image_generations (status);

CREATE INDEX IF NOT EXISTS video_generations_shot_id_generation_mode_idx
    ON public.video_generations (shot_id, generation_mode);

CREATE INDEX IF NOT EXISTS video_generations_target_last_frame_generation_id_idx
    ON public.video_generations (target_last_frame_generation_id);


-- ============================================================
-- 7. IMAGE GENERATION UPDATED_AT
-- ============================================================

CREATE OR REPLACE FUNCTION public.set_image_generations_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$;

CREATE TRIGGER set_image_generations_updated_at
BEFORE UPDATE ON public.image_generations
FOR EACH ROW
EXECUTE FUNCTION public.set_image_generations_updated_at();

-- ============================================================
-- SVideo Studio
-- Migration: Image Generation Pipeline for First & Last Frames
-- Migration ID: 202612210002
--
-- Purpose:
--   1. Extend public.image_generations (from 202609230001) with project_id,
--      frame_type ('first' | 'last'), steps, cfg_scale, is_approved, is_active.
--   2. Add shot-level image-generation configuration and active first/last
--      frame generation pointers to public.shots.
--
-- Additive only: preserves all existing tables, rows, and continuity fields.
-- ============================================================


-- ============================================================
-- 1. EXTEND IMAGE GENERATIONS TABLE
-- ============================================================

ALTER TABLE public.image_generations
    ADD COLUMN IF NOT EXISTS project_id UUID,
    ADD COLUMN IF NOT EXISTS frame_type TEXT NOT NULL DEFAULT 'first',
    ADD COLUMN IF NOT EXISTS steps INTEGER,
    ADD COLUMN IF NOT EXISTS cfg_scale NUMERIC,
    ADD COLUMN IF NOT EXISTS is_approved BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT FALSE;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'image_generations_project_id_fkey'
    ) THEN
        ALTER TABLE public.image_generations
            ADD CONSTRAINT image_generations_project_id_fkey
            FOREIGN KEY (project_id)
            REFERENCES public.projects(id)
            ON DELETE CASCADE;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'image_generations_frame_type_check'
    ) THEN
        ALTER TABLE public.image_generations
            ADD CONSTRAINT image_generations_frame_type_check
            CHECK (frame_type IN ('first', 'last'));
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'image_generations_steps_check'
    ) THEN
        ALTER TABLE public.image_generations
            ADD CONSTRAINT image_generations_steps_check
            CHECK (steps IS NULL OR steps > 0);
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'image_generations_cfg_scale_check'
    ) THEN
        ALTER TABLE public.image_generations
            ADD CONSTRAINT image_generations_cfg_scale_check
            CHECK (cfg_scale IS NULL OR cfg_scale >= 0);
    END IF;
END
$$;


-- ============================================================
-- 2. SHOT-LEVEL IMAGE GENERATION CONFIGURATION
-- ============================================================

ALTER TABLE public.shots
    ADD COLUMN IF NOT EXISTS generate_frames BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS first_frame_prompt TEXT,
    ADD COLUMN IF NOT EXISTS last_frame_prompt TEXT,
    ADD COLUMN IF NOT EXISTS image_negative_prompt TEXT,
    ADD COLUMN IF NOT EXISTS image_width INTEGER,
    ADD COLUMN IF NOT EXISTS image_height INTEGER,
    ADD COLUMN IF NOT EXISTS image_seed BIGINT,
    ADD COLUMN IF NOT EXISTS image_steps INTEGER,
    ADD COLUMN IF NOT EXISTS image_cfg_scale NUMERIC,
    ADD COLUMN IF NOT EXISTS image_model_name TEXT,
    ADD COLUMN IF NOT EXISTS active_first_frame_generation_id UUID,
    ADD COLUMN IF NOT EXISTS active_last_frame_generation_id UUID;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'shots_active_first_frame_generation_id_fkey'
    ) THEN
        ALTER TABLE public.shots
            ADD CONSTRAINT shots_active_first_frame_generation_id_fkey
            FOREIGN KEY (active_first_frame_generation_id)
            REFERENCES public.image_generations(id)
            ON DELETE SET NULL;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'shots_active_last_frame_generation_id_fkey'
    ) THEN
        ALTER TABLE public.shots
            ADD CONSTRAINT shots_active_last_frame_generation_id_fkey
            FOREIGN KEY (active_last_frame_generation_id)
            REFERENCES public.image_generations(id)
            ON DELETE SET NULL;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'shots_image_width_check'
    ) THEN
        ALTER TABLE public.shots
            ADD CONSTRAINT shots_image_width_check
            CHECK (image_width IS NULL OR image_width > 0);
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'shots_image_height_check'
    ) THEN
        ALTER TABLE public.shots
            ADD CONSTRAINT shots_image_height_check
            CHECK (image_height IS NULL OR image_height > 0);
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'shots_image_steps_check'
    ) THEN
        ALTER TABLE public.shots
            ADD CONSTRAINT shots_image_steps_check
            CHECK (image_steps IS NULL OR image_steps > 0);
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'shots_image_cfg_scale_check'
    ) THEN
        ALTER TABLE public.shots
            ADD CONSTRAINT shots_image_cfg_scale_check
            CHECK (image_cfg_scale IS NULL OR image_cfg_scale >= 0);
    END IF;
END
$$;


-- ============================================================
-- 3. INDEXES
-- ============================================================

CREATE INDEX IF NOT EXISTS image_generations_project_id_idx
    ON public.image_generations (project_id);

CREATE INDEX IF NOT EXISTS image_generations_shot_id_frame_type_idx
    ON public.image_generations (shot_id, frame_type);

CREATE INDEX IF NOT EXISTS image_generations_is_active_idx
    ON public.image_generations (shot_id, frame_type, is_active)
    WHERE is_active = TRUE;

CREATE INDEX IF NOT EXISTS shots_active_first_frame_generation_id_idx
    ON public.shots (active_first_frame_generation_id);

CREATE INDEX IF NOT EXISTS shots_active_last_frame_generation_id_idx
    ON public.shots (active_last_frame_generation_id);

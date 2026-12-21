-- ============================================================
-- SVideo Studio
-- Migration: Modular Audio Pipeline
-- Migration ID: 202612210001
--
-- Purpose:
--   1. Add independent shot-level audio configuration fields to public.shots.
--   2. Add public.audio_generations table to store versioned audio generation
--      history across ambience, sfx, dialogue, and music tracks without
--      overwriting previous successful generations.
--
-- Additive only: no existing tables, columns, or rows are modified/dropped.
-- Existing sfx_generations and voice_generations tables are preserved.
-- ============================================================


-- ============================================================
-- 1. SHOT-LEVEL AUDIO CONFIGURATION COLUMNS
-- ============================================================

ALTER TABLE public.shots
    ADD COLUMN IF NOT EXISTS generate_ambience BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS generate_sfx BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS generate_dialogue BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS generate_music BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS ambience_prompt TEXT,
    ADD COLUMN IF NOT EXISTS sfx_prompt TEXT,
    ADD COLUMN IF NOT EXISTS dialogue_text TEXT,
    ADD COLUMN IF NOT EXISTS dialogue_voice TEXT,
    ADD COLUMN IF NOT EXISTS dialogue_speed NUMERIC NOT NULL DEFAULT 1.0,
    ADD COLUMN IF NOT EXISTS music_prompt TEXT,
    ADD COLUMN IF NOT EXISTS audio_volume NUMERIC NOT NULL DEFAULT 1.0,
    ADD COLUMN IF NOT EXISTS ambience_volume NUMERIC NOT NULL DEFAULT 0.6,
    ADD COLUMN IF NOT EXISTS sfx_volume NUMERIC NOT NULL DEFAULT 0.8,
    ADD COLUMN IF NOT EXISTS dialogue_volume NUMERIC NOT NULL DEFAULT 1.0,
    ADD COLUMN IF NOT EXISTS music_volume NUMERIC NOT NULL DEFAULT 0.4;


-- ============================================================
-- 2. AUDIO GENERATIONS TABLE (VERSIONED HISTORY)
-- ============================================================

CREATE TABLE IF NOT EXISTS public.audio_generations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    shot_id UUID NOT NULL,
    audio_type TEXT NOT NULL,
    model_name TEXT NOT NULL,
    prompt TEXT NOT NULL,
    model_config JSONB,
    file_path TEXT,
    duration_ms BIGINT,
    status TEXT NOT NULL DEFAULT 'queued',
    error_message TEXT,
    started_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT audio_generations_shot_id_fkey
        FOREIGN KEY (shot_id)
        REFERENCES public.shots(id)
        ON DELETE CASCADE,
    CONSTRAINT audio_generations_audio_type_check
        CHECK (audio_type IN ('ambience', 'sfx', 'dialogue', 'music')),
    CONSTRAINT audio_generations_status_check
        CHECK (status IN ('queued', 'running', 'completed', 'failed', 'cancelled')),
    CONSTRAINT audio_generations_duration_ms_check
        CHECK (duration_ms IS NULL OR duration_ms >= 0)
);


-- ============================================================
-- 3. SHOT VOLUME & SPEED CHECK CONSTRAINTS
-- ============================================================

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'shots_dialogue_speed_check'
    ) THEN
        ALTER TABLE public.shots
            ADD CONSTRAINT shots_dialogue_speed_check
            CHECK (dialogue_speed > 0 AND dialogue_speed <= 3.0);
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'shots_audio_volume_check'
    ) THEN
        ALTER TABLE public.shots
            ADD CONSTRAINT shots_audio_volume_check
            CHECK (audio_volume >= 0 AND audio_volume <= 2.0);
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'shots_ambience_volume_check'
    ) THEN
        ALTER TABLE public.shots
            ADD CONSTRAINT shots_ambience_volume_check
            CHECK (ambience_volume >= 0 AND ambience_volume <= 2.0);
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'shots_sfx_volume_check'
    ) THEN
        ALTER TABLE public.shots
            ADD CONSTRAINT shots_sfx_volume_check
            CHECK (sfx_volume >= 0 AND sfx_volume <= 2.0);
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'shots_dialogue_volume_check'
    ) THEN
        ALTER TABLE public.shots
            ADD CONSTRAINT shots_dialogue_volume_check
            CHECK (dialogue_volume >= 0 AND dialogue_volume <= 2.0);
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'shots_music_volume_check'
    ) THEN
        ALTER TABLE public.shots
            ADD CONSTRAINT shots_music_volume_check
            CHECK (music_volume >= 0 AND music_volume <= 2.0);
    END IF;
END
$$;


-- ============================================================
-- 4. INDEXES
-- ============================================================

CREATE INDEX IF NOT EXISTS audio_generations_shot_id_idx
    ON public.audio_generations (shot_id);

CREATE INDEX IF NOT EXISTS audio_generations_shot_id_audio_type_idx
    ON public.audio_generations (shot_id, audio_type);

CREATE INDEX IF NOT EXISTS audio_generations_status_idx
    ON public.audio_generations (status);

CREATE INDEX IF NOT EXISTS audio_generations_created_at_idx
    ON public.audio_generations (created_at DESC);


-- ============================================================
-- 5. UPDATED_AT TRIGGER
-- ============================================================

CREATE OR REPLACE FUNCTION public.set_audio_generations_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS set_audio_generations_updated_at
    ON public.audio_generations;

CREATE TRIGGER set_audio_generations_updated_at
BEFORE UPDATE ON public.audio_generations
FOR EACH ROW
EXECUTE FUNCTION public.set_audio_generations_updated_at();


-- ============================================================
-- 6. COMMENTS
-- ============================================================

COMMENT ON TABLE public.audio_generations IS
    'Versioned audio generation history per shot across ambience, sfx, dialogue, and music tracks.';

COMMENT ON COLUMN public.audio_generations.model_config IS
    'JSON snapshot of model settings used for this generation (speed, voice, variant, offsets, etc.).';

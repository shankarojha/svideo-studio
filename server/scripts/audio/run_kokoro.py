#!/usr/bin/env python3
"""
SVideo Studio — Kokoro TTS ROCm worker.

Runs in a short-lived subprocess so PyTorch/ROCm releases 100% of VRAM on exit.
Strictly checks GPU availability when --require-gpu is set (no silent CPU fallback).
Bengali is NOT supported by upstream hexgrad/kokoro and is rejected explicitly.
"""

import argparse
import json
import sys
import traceback
from pathlib import Path

SUPPORTED_LANG_CODES = {"a", "b", "e", "f", "h", "i", "j", "p", "z"}


def parse_args() -> argparse.Namespace:
    p = argparse.ArgumentParser()
    p.add_argument("--text", required=True)
    p.add_argument("--voice", default="af_heart")
    p.add_argument("--lang-code", default="a")
    p.add_argument("--speed", type=float, default=1.0)
    p.add_argument("--output-path", required=True)
    p.add_argument("--model-dir", default="")
    p.add_argument("--require-gpu", action="store_true")
    return p.parse_args()


def main() -> int:
    args = parse_args()

    if args.lang_code not in SUPPORTED_LANG_CODES:
        print(
            f"Unsupported Kokoro lang_code '{args.lang_code}'. "
            f"Supported: {sorted(SUPPORTED_LANG_CODES)}. (Bengali is not natively supported.)",
            file=sys.stderr,
        )
        return 2

    try:
        import numpy as np
        import soundfile as sf
        import torch
        from kokoro import KPipeline
    except Exception as exc:
        print(f"Missing Kokoro dependencies in Python env: {exc}", file=sys.stderr)
        return 3

    if args.require_gpu and not torch.cuda.is_available():
        print(
            "ROCm GPU is not available (torch.cuda.is_available() == False). "
            "Refusing silent CPU fallback.",
            file=sys.stderr,
        )
        return 4

    device = "cuda" if torch.cuda.is_available() else "cpu"

    if args.model_dir:
        model_dir = Path(args.model_dir).resolve()
        if not model_dir.is_dir():
            print(f"KOKORO_MODEL_DIR does not exist: {model_dir}", file=sys.stderr)
            return 5

    if device == "cuda":
        torch.cuda.reset_peak_memory_stats()

    pipeline = KPipeline(lang_code=args.lang_code, device=device)
    chunks = []
    for _graphemes, _phonemes, audio in pipeline(
        args.text,
        voice=args.voice,
        speed=args.speed,
    ):
        if audio is not None:
            chunks.append(audio.detach().cpu().numpy() if hasattr(audio, "detach") else np.asarray(audio))

    if not chunks:
        print("Kokoro produced no audio samples.", file=sys.stderr)
        return 6

    waveform = np.concatenate(chunks, axis=0)
    sample_rate = 24000
    output_path = Path(args.output_path).resolve()
    output_path.parent.mkdir(parents=True, exist_ok=True)
    sf.write(str(output_path), waveform, sample_rate)

    duration_ms = int(round((len(waveform) / sample_rate) * 1000))
    peak_vram_mb = (
        round(torch.cuda.max_memory_allocated() / (1024 * 1024), 1)
        if device == "cuda"
        else None
    )

    print(
        json.dumps(
            {
                "outputPath": str(output_path),
                "durationMs": duration_ms,
                "sampleRate": sample_rate,
                "device": device,
                "peakVramMb": peak_vram_mb,
                "voice": args.voice,
                "langCode": args.lang_code,
            }
        )
    )
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except Exception:
        traceback.print_exc(file=sys.stderr)
        sys.exit(1)

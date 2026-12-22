#!/usr/bin/env python3
"""
SVideo Studio — MMAudio ROCm worker.

Runs in a short-lived subprocess so PyTorch/ROCm releases 100% of VRAM on exit.
Strictly checks GPU availability when --require-gpu is set (no silent CPU fallback).
Does NOT download model checkpoints automatically.
"""

import argparse
import json
import os
import sys
import traceback
from pathlib import Path


def parse_args() -> argparse.Namespace:
    p = argparse.ArgumentParser()
    p.add_argument("--repo-dir", required=True)
    p.add_argument("--model-dir", default="")
    p.add_argument("--variant", default="large_44k_v2")
    p.add_argument("--prompt", required=True)
    p.add_argument("--negative-prompt", default="")
    p.add_argument("--video-path", default="")
    p.add_argument("--duration", type=float, required=True)
    p.add_argument("--steps", type=int, default=25)
    p.add_argument("--cfg-strength", type=float, default=4.5)
    p.add_argument("--seed", type=int, default=42)
    p.add_argument("--output-path", required=True)
    p.add_argument("--require-gpu", action="store_true")
    return p.parse_args()


def main() -> int:
    args = parse_args()

    try:
        import torch
    except Exception as exc:
        print(f"Missing PyTorch in MMAudio Python env: {exc}", file=sys.stderr)
        return 2

    try:
        import torchaudio  # type: ignore
    except Exception:
        torchaudio = None  # type: ignore

    try:
        import soundfile as sf  # type: ignore
    except Exception:
        sf = None  # type: ignore

    if torchaudio is None and sf is None:
        print("Neither torchaudio nor soundfile is installed in MMAudio Python env.", file=sys.stderr)
        return 2

    if args.require_gpu and not torch.cuda.is_available():
        print(
            "ROCm GPU is not available (torch.cuda.is_available() == False). "
            "Refusing silent CPU fallback.",
            file=sys.stderr,
        )
        return 3

    device = "cuda" if torch.cuda.is_available() else "cpu"
    dtype = torch.bfloat16 if device == "cuda" else torch.float32

    repo_dir = Path(args.repo_dir).resolve()
    if not repo_dir.is_dir():
        print(f"MMAUDIO_REPO_DIR does not exist: {repo_dir}", file=sys.stderr)
        return 4

    sys.path.insert(0, str(repo_dir))

    if args.model_dir:
        os.environ["MMAUDIO_MODEL_DIR"] = str(Path(args.model_dir).resolve())

    try:
        from mmaudio.eval_utils import (
            ModelConfig,
            all_model_cfg,
            generate,
            load_video,
            setup_eval_logging,
        )
        from mmaudio.model.flow_matching import FlowMatching
        from mmaudio.model.networks import MMAudio, get_my_mmaudio
        from mmaudio.model.utils.features_utils import FeaturesUtils
    except Exception as exc:
        print(f"Failed to import MMAudio from {repo_dir}: {exc}", file=sys.stderr)
        return 5

    setup_eval_logging()
    torch.manual_seed(args.seed)

    if args.variant not in all_model_cfg:
        print(
            f"Unknown MMAudio variant '{args.variant}'. Available: {list(all_model_cfg.keys())}",
            file=sys.stderr,
        )
        return 6

    model_cfg: ModelConfig = all_model_cfg[args.variant]
    model_cfg.model_path = Path(model_cfg.model_path)
    if args.model_dir:
        candidate = Path(args.model_dir) / model_cfg.model_path.name
        if not candidate.exists():
            print(
                f"MMAudio checkpoint not found at {candidate}. "
                "Automatic model downloads are disabled.",
                file=sys.stderr,
            )
            return 7
        model_cfg.model_path = candidate
    elif not model_cfg.model_path.exists():
        print(
            f"MMAudio checkpoint not found at {model_cfg.model_path}. "
            "Set MMAUDIO_MODEL_DIR to your local weights folder. "
            "Automatic model downloads are disabled.",
            file=sys.stderr,
        )
        return 7

    if device == "cuda":
        torch.cuda.reset_peak_memory_stats()

    net: MMAudio = get_my_mmaudio(model_cfg.model_name).to(device, dtype).eval()
    net.load_weights(torch.load(model_cfg.model_path, map_location=device, weights_only=True))

    rng = torch.Generator(device=device)
    rng.manual_seed(args.seed)
    fm = FlowMatching(min_sigma=0, inference_mode="euler", num_steps=args.steps)

    def resolve_ext_ckpt(rel_or_abs: str | Path | None) -> Path | None:
        if rel_or_abs is None:
            return None
        p = Path(rel_or_abs)
        if p.is_file():
            return p
        bases = [repo_dir]
        if args.model_dir:
            bases.insert(0, Path(args.model_dir).resolve().parent)
            bases.insert(0, Path(args.model_dir).resolve())
        for base in bases:
            cand1 = base / p
            if cand1.is_file():
                return cand1
            cand2 = base / p.name
            if cand2.is_file():
                return cand2
        return p

    feature_utils = FeaturesUtils(
        tod_vae_ckpt=resolve_ext_ckpt(model_cfg.vae_path),
        synchformer_ckpt=resolve_ext_ckpt(model_cfg.synchformer_ckpt),
        enable_conditions=True,
        mode=model_cfg.mode,
        bigvgan_vocoder_ckpt=resolve_ext_ckpt(model_cfg.bigvgan_16k_path),
        need_vae_encoder=False,
    ).to(device, dtype).eval()

    video_frames = None
    sync_frames = None
    duration = float(args.duration)

    if args.video_path:
        vp = Path(args.video_path)
        if not vp.is_file():
            print(f"Conditioning video not found: {vp}", file=sys.stderr)
            return 8
        video_info = load_video(vp, duration)
        video_frames = video_info.clip_frames.unsqueeze(0)
        sync_frames = video_info.sync_frames.unsqueeze(0)
        duration = float(video_info.duration_sec)

    model_cfg.seq_cfg.duration = duration
    net.update_seq_lengths(
        model_cfg.seq_cfg.latent_seq_len,
        model_cfg.seq_cfg.clip_seq_len,
        model_cfg.seq_cfg.sync_seq_len,
    )

    with torch.inference_mode():
        audios = generate(
            clip_video=video_frames,
            sync_video=sync_frames,
            text=[args.prompt],
            negative_text=[args.negative_prompt] if args.negative_prompt else None,
            feature_utils=feature_utils,
            net=net,
            fm=fm,
            rng=rng,
            cfg_strength=args.cfg_strength,
        )

    audio = audios.float().cpu()[0]
    output_path = Path(args.output_path).resolve()
    output_path.parent.mkdir(parents=True, exist_ok=True)
    if torchaudio is not None:
        torchaudio.save(str(output_path), audio, model_cfg.seq_cfg.sampling_rate)
    else:
        data = audio.numpy()
        if data.ndim == 2:
            data = data.T
        sf.write(str(output_path), data, model_cfg.seq_cfg.sampling_rate)

    peak_vram_mb = (
        round(torch.cuda.max_memory_allocated() / (1024 * 1024), 1)
        if device == "cuda"
        else None
    )

    print(
        json.dumps(
            {
                "outputPath": str(output_path),
                "durationMs": int(round(duration * 1000)),
                "sampleRate": model_cfg.seq_cfg.sampling_rate,
                "device": device,
                "peakVramMb": peak_vram_mb,
                "variant": args.variant,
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

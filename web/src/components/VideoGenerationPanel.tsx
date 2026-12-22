import { useCallback, useEffect, useState } from "react";
import {
  generateShotVideo,
  getShotVideoGenerations,
  getVideoMediaUrl,
  getVideoStatus,
} from "../api/video";
import type {
  VideoGenerationRecord,
  VideoModelChoice,
  VideoSystemStatus,
  WanCustomLoraSpec,
} from "../types/video";
import "./VideoGenerationPanel.css";

interface VideoGenerationPanelProps {
  shotId: string;
}

const DEFAULT_LORAS: WanCustomLoraSpec[] = [
  { enabled: false, loraName: "", strength: 0.8 },
  { enabled: false, loraName: "", strength: 0.8 },
  { enabled: false, loraName: "", strength: 0.8 },
];

export function VideoGenerationPanel({ shotId }: VideoGenerationPanelProps) {
  const [status, setStatus] = useState<VideoSystemStatus | null>(null);
  const [history, setHistory] = useState<VideoGenerationRecord[]>([]);
  const [videoModel, setVideoModel] = useState<VideoModelChoice>("ltxv");
  const [promptOverride, setPromptOverride] = useState("");
  const [videoSeed, setVideoSeed] = useState(424242);

  // Wan 2.2 TI2V-5B options
  const [wanMode, setWanMode] = useState<"t2v" | "i2v">("t2v");
  const [wanSteps, setWanSteps] = useState(20);
  const [wanCfg, setWanCfg] = useState(5.0);
  const [wanShift, setWanShift] = useState(8.0);
  const [wanSampler, setWanSampler] = useState("uni_pc");
  const [wanScheduler, setWanScheduler] = useState("simple");
  const [wanNegativePrompt, setWanNegativePrompt] = useState("");
  const [customLoras, setCustomLoras] = useState<WanCustomLoraSpec[]>(DEFAULT_LORAS);

  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setError(null);
    try {
      const sys = await getVideoStatus();
      setStatus(sys);
      if (sys.compatibleWanLoras.length > 0) {
        setCustomLoras((prev) =>
          prev.map((slot) =>
            slot.loraName ? slot : { ...slot, loraName: sys.compatibleWanLoras[0]! },
          ),
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load video status.");
    }

    if (!shotId.trim()) return;
    try {
      const list = await getShotVideoGenerations(shotId.trim());
      setHistory(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load video history.");
    }
  }, [shotId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleLoraChange = (
    idx: number,
    patch: Partial<WanCustomLoraSpec>,
  ) => {
    setCustomLoras((prev) =>
      prev.map((item, i) => (i === idx ? { ...item, ...patch } : item)),
    );
  };

  const handleGenerate = async () => {
    if (!shotId.trim()) {
      setError("Enter a valid Shot ID first.");
      return;
    }
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      await generateShotVideo(shotId.trim(), {
        videoModel,
        promptOverride: promptOverride.trim() || undefined,
        videoSeed,
        wanOptions:
          videoModel === "wan22_ti2v_5b"
            ? {
                mode: wanMode,
                negativePrompt: wanNegativePrompt.trim() || undefined,
                steps: wanSteps,
                cfg: wanCfg,
                samplerName: wanSampler,
                scheduler: wanScheduler,
                shift: wanShift,
                customLoras: customLoras.filter((l) => l.enabled && l.loraName),
              }
            : undefined,
      });
      setMessage(`Video generated with ${videoModel}.`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Video generation failed.");
    } finally {
      setBusy(false);
    }
  };

  const selectedModelInfo = status?.models.find((m) => m.id === videoModel);
  const wanInfo = status?.models.find((m) => m.id === "wan22_ti2v_5b");
  const latestCompleted = history.find((h) => h.status === "completed" && h.output_video_path);

  return (
    <section className="vid-panel">
      <header className="vid-panel__header">
        <div>
          <h2>Video Generation</h2>
          <p className="vid-panel__subtitle">
            Select LTX-Video 2B Distilled (default) or Wan 2.2 TI2V-5B with dynamic LoRA chaining.
          </p>
        </div>
        <button type="button" onClick={() => void loadData()} disabled={busy}>
          Refresh Video Status
        </button>
      </header>

      {error && <div className="vid-alert vid-alert--error">{error}</div>}
      {message && <div className="vid-alert vid-alert--ok">{message}</div>}

      <div className="vid-row">
        <label>
          Video Model
          <select
            value={videoModel}
            onChange={(e) => setVideoModel(e.target.value as VideoModelChoice)}
          >
            {(status?.models ?? []).map((m) => (
              <option key={m.id} value={m.id}>
                {m.label} {m.available ? "(Ready)" : "(Unavailable)"}
              </option>
            ))}
          </select>
        </label>

        <label>
          Seed
          <input
            type="number"
            min={0}
            value={videoSeed}
            onChange={(e) => setVideoSeed(Number(e.target.value))}
          />
        </label>
      </div>

      {selectedModelInfo && !selectedModelInfo.available && (
        <p className="vid-note">
          Missing requirements: {(selectedModelInfo.missingRequirements ?? []).join(", ") || "ComfyUI offline"}
        </p>
      )}

      <label className="vid-prompt">
        Prompt Override (optional — leaves shot&apos;s saved video_prompt untouched)
        <textarea
          rows={3}
          placeholder="Optional prompt override for this generation..."
          value={promptOverride}
          onChange={(e) => setPromptOverride(e.target.value)}
        />
      </label>

      {videoModel === "wan22_ti2v_5b" && (
        <div className="vid-wan-box">
          <div className="vid-row">
            <label>
              Wan Mode
              <select
                value={wanMode}
                onChange={(e) => setWanMode(e.target.value as "t2v" | "i2v")}
              >
                <option value="t2v">Text-to-Video (prompt only)</option>
                <option value="i2v">Image-to-Video (uses shot active first frame)</option>
              </select>
            </label>

            <label>
              Steps
              <input
                type="number"
                min={1}
                max={60}
                value={wanSteps}
                onChange={(e) => setWanSteps(Number(e.target.value))}
              />
            </label>

            <label>
              CFG
              <input
                type="number"
                step={0.5}
                min={0.5}
                max={20}
                value={wanCfg}
                onChange={(e) => setWanCfg(Number(e.target.value))}
              />
            </label>

            <label>
              Shift
              <input
                type="number"
                step={0.5}
                min={1}
                max={20}
                value={wanShift}
                onChange={(e) => setWanShift(Number(e.target.value))}
              />
            </label>

            <label>
              Sampler
              <input
                type="text"
                value={wanSampler}
                onChange={(e) => setWanSampler(e.target.value)}
              />
            </label>

            <label>
              Scheduler
              <input
                type="text"
                value={wanScheduler}
                onChange={(e) => setWanScheduler(e.target.value)}
              />
            </label>
          </div>

          <label className="vid-prompt">
            Wan Negative Prompt (optional)
            <input
              type="text"
              placeholder="Leave blank to use default Wan negative prompt..."
              value={wanNegativePrompt}
              onChange={(e) => setWanNegativePrompt(e.target.value)}
            />
          </label>

          <div className="vid-loras">
            <div className="vid-loras__head">
              <strong>Custom LoRAs (Wan 2.2 TI2V-5B via LoraLoaderModelOnly)</strong>
              <span className="vid-speed-note">
                Speed LoRA: Disabled ({wanInfo?.speedLoraReason ?? "no verified TI2V-5B Speed LoRA"})
              </span>
            </div>

            {customLoras.map((slot, idx) => (
              <div key={idx} className="vid-lora-row">
                <label className="vid-lora-enable">
                  <input
                    type="checkbox"
                    checked={slot.enabled}
                    onChange={(e) => handleLoraChange(idx, { enabled: e.target.checked })}
                  />
                  LoRA {idx + 1}
                </label>

                <select
                  value={slot.loraName}
                  onChange={(e) => handleLoraChange(idx, { loraName: e.target.value })}
                  disabled={!slot.enabled}
                >
                  {(status?.compatibleWanLoras ?? []).length === 0 ? (
                    <option value="">No compatible Wan 2.2 TI2V-5B LoRAs installed</option>
                  ) : (
                    (status?.compatibleWanLoras ?? []).map((name) => (
                      <option key={name} value={name}>
                        {name}
                      </option>
                    ))
                  )}
                </select>

                <label className="vid-lora-strength">
                  Strength: {slot.strength.toFixed(2)}
                  <input
                    type="range"
                    min={-2.0}
                    max={2.0}
                    step={0.05}
                    value={slot.strength}
                    disabled={!slot.enabled}
                    onChange={(e) =>
                      handleLoraChange(idx, { strength: Number(e.target.value) })
                    }
                  />
                </label>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="vid-actions">
        <button
          type="button"
          disabled={busy || !selectedModelInfo?.available}
          onClick={() => void handleGenerate()}
        >
          {busy
            ? "Generating Video..."
            : `Generate Video (${videoModel === "wan22_ti2v_5b" ? "Wan 2.2 TI2V-5B" : "LTX-Video 2B"})`}
        </button>
      </div>

      {latestCompleted?.output_video_path && (
        <div className="vid-preview">
          <strong>
            Latest Video ({latestCompleted.model_name ?? latestCompleted.generation_mode}):
          </strong>
          <video
            controls
            src={getVideoMediaUrl(latestCompleted.output_video_path)}
            width="420"
          />
        </div>
      )}
    </section>
  );
}

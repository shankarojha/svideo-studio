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
  const [videoModel, setVideoModel] = useState<VideoModelChoice>("wan22_ti2v_5b");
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

  // Wan 2.2 14B I2V (Experimental) options
  const [wan14bMode, setWan14bMode] = useState<"i2v" | "fflf">("i2v");
  const [wan14bFrames, setWan14bFrames] = useState(17);
  const [wan14bFps, setWan14bFps] = useState(16);
  const [wan14bSteps, setWan14bSteps] = useState(20);
  const [wan14bCfg, setWan14bCfg] = useState(4.0);
  const [wan14bShift, setWan14bShift] = useState(8.0);
  const [wan14bSampler, setWan14bSampler] = useState("euler");
  const [wan14bScheduler, setWan14bScheduler] = useState("simple");
  const [wan14bNegativePrompt, setWan14bNegativePrompt] = useState("");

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
        wan14bOptions:
          videoModel === "wan22_14b_i2v"
            ? {
                mode: wan14bMode,
                negativePrompt: wan14bNegativePrompt.trim() || undefined,
                width: 832,
                height: 480,
                frames: wan14bFrames,
                fps: wan14bFps,
                steps: wan14bSteps,
                cfg: wan14bCfg,
                samplerName: wan14bSampler,
                scheduler: wan14bScheduler,
                shift: wan14bShift,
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
            Select Wan TI2V-5B (default), LTX-Video 2B Distilled, or Wan 2.2 14B I2V (Experimental).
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

      {videoModel === "wan22_14b_i2v" && (
        <div className="vid-wan-box">
          <p className="vid-note">
            <strong>High Memory Warning (Experimental):</strong> Wan 2.2 14B Q4_K_M swaps HighNoise &amp; LowNoise experts (~10 GB each) through 16 GB RAM/swap. Keep resolution at 832x480 and frames at 17 (1s) or 49 (3s).
          </p>
          <div className="vid-row">
            <label>
              14B Mode
              <select
                value={wan14bMode}
                onChange={(e) => setWan14bMode(e.target.value as "i2v" | "fflf")}
              >
                <option value="i2v">I2V (First Frame)</option>
                <option value="fflf">FFLF (First &amp; Last Frame)</option>
              </select>
            </label>

            <label>
              Frames (4n+1)
              <input
                type="number"
                min={9}
                max={49}
                step={4}
                value={wan14bFrames}
                onChange={(e) => setWan14bFrames(Number(e.target.value))}
              />
            </label>

            <label>
              FPS
              <input
                type="number"
                min={8}
                max={24}
                value={wan14bFps}
                onChange={(e) => setWan14bFps(Number(e.target.value))}
              />
            </label>

            <label>
              Steps
              <input
                type="number"
                min={4}
                max={40}
                value={wan14bSteps}
                onChange={(e) => setWan14bSteps(Number(e.target.value))}
              />
            </label>

            <label>
              CFG
              <input
                type="number"
                step={0.5}
                min={1}
                max={12}
                value={wan14bCfg}
                onChange={(e) => setWan14bCfg(Number(e.target.value))}
              />
            </label>

            <label>
              Shift
              <input
                type="number"
                step={0.5}
                min={1}
                max={16}
                value={wan14bShift}
                onChange={(e) => setWan14bShift(Number(e.target.value))}
              />
            </label>
          </div>

          <div className="vid-row">
            <label>
              Sampler
              <input
                type="text"
                value={wan14bSampler}
                onChange={(e) => setWan14bSampler(e.target.value)}
              />
            </label>
            <label>
              Scheduler
              <input
                type="text"
                value={wan14bScheduler}
                onChange={(e) => setWan14bScheduler(e.target.value)}
              />
            </label>
          </div>

          <label className="vid-prompt">
            Negative Prompt (optional)
            <textarea
              rows={2}
              placeholder="Optional negative prompt..."
              value={wan14bNegativePrompt}
              onChange={(e) => setWan14bNegativePrompt(e.target.value)}
            />
          </label>
        </div>
      )}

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

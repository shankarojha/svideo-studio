import { useCallback, useEffect, useMemo, useState, type ChangeEvent } from "react";
import {
  activateFrameGeneration,
  deriveShotFramePrompts,
  generateFrameImage,
  getImageMediaUrl,
  getImageStatus,
  getShotImageOverview,
  runSequentialShotPipeline,
  updateShotImageConfig,
  uploadReplacementFrame,
} from "../api/image";
import type {
  FrameType,
  ImageGenerationRecord,
  ImageModelFamily,
  ImageSystemStatus,
  ShotImageConfig,
} from "../types/image";
import "./ImageGenerationPanel.css";

interface ImageGenerationPanelProps {
  shotId: string;
}

const DEFAULT_CONFIG: ShotImageConfig = {
  generateFrames: false,
  firstFramePrompt: "",
  lastFramePrompt: "",
  imageNegativePrompt: "blurry, low quality, deformed, watermark, inconsistent clothing",
  imageWidth: 1024,
  imageHeight: 1024,
  imageSeed: 42,
  imageSteps: 25,
  imageCfgScale: 6.5,
  imageModelName: "sdxl",
  activeFirstFrameGenerationId: null,
  activeLastFrameGenerationId: null,
};

export function ImageGenerationPanel({ shotId }: ImageGenerationPanelProps) {
  const [status, setStatus] = useState<ImageSystemStatus | null>(null);
  const [config, setConfig] = useState<ShotImageConfig>(DEFAULT_CONFIG);
  const [generations, setGenerations] = useState<ImageGenerationRecord[]>([]);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Shared continuity context builder state
  const [showContextBuilder, setShowContextBuilder] = useState(false);
  const [sceneDesc, setSceneDesc] = useState("");
  const [character, setCharacter] = useState("");
  const [clothing, setClothing] = useState("");
  const [lighting, setLighting] = useState("");
  const [weather, setWeather] = useState("");
  const [camera, setCamera] = useState("");
  const [artDirection, setArtDirection] = useState("");
  const [firstAction, setFirstAction] = useState("");
  const [lastOutcome, setLastOutcome] = useState("");

  const loadData = useCallback(async () => {
    setError(null);
    try {
      const sys = await getImageStatus();
      setStatus(sys);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load image status.");
    }

    if (!shotId.trim()) return;

    try {
      const overview = await getShotImageOverview(shotId.trim());
      setConfig({
        ...DEFAULT_CONFIG,
        ...overview.config,
      });
      setGenerations(overview.generations);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load shot image data.");
    }
  }, [shotId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const firstHistory = useMemo(
    () => generations.filter((g) => g.frame_type === "first"),
    [generations],
  );
  const lastHistory = useMemo(
    () => generations.filter((g) => g.frame_type === "last"),
    [generations],
  );

  const activeFirst = useMemo(
    () =>
      firstHistory.find((g) => g.id === config.activeFirstFrameGenerationId) ??
      firstHistory.find((g) => g.is_active) ??
      firstHistory.find((g) => g.status === "completed") ??
      null,
    [firstHistory, config.activeFirstFrameGenerationId],
  );

  const activeLast = useMemo(
    () =>
      lastHistory.find((g) => g.id === config.activeLastFrameGenerationId) ??
      lastHistory.find((g) => g.is_active) ??
      lastHistory.find((g) => g.status === "completed") ??
      null,
    [lastHistory, config.activeLastFrameGenerationId],
  );

  const saveConfig = async (patch: Partial<ShotImageConfig>) => {
    const next = { ...config, ...patch };
    setConfig(next);
    if (!shotId.trim()) return;
    try {
      await updateShotImageConfig(shotId.trim(), patch);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save image settings.");
    }
  };

  const handleDerivePrompts = async () => {
    if (!shotId.trim() || !sceneDesc.trim()) {
      setError("Shot ID and Scene Description are required to derive continuity prompts.");
      return;
    }
    setBusyAction("derive");
    setError(null);
    setMessage(null);
    try {
      const derived = await deriveShotFramePrompts(shotId.trim(), {
        sceneDescription: sceneDesc,
        characterAppearance: character || undefined,
        clothing: clothing || undefined,
        lighting: lighting || undefined,
        weather: weather || undefined,
        cameraPerspective: camera || undefined,
        artDirection: artDirection || undefined,
        firstStateAction: firstAction || undefined,
        lastStateOutcome: lastOutcome || undefined,
        saveToShot: true,
      });
      setConfig((prev) => ({
        ...prev,
        firstFramePrompt: derived.firstFramePrompt,
        lastFramePrompt: derived.lastFramePrompt,
        imageNegativePrompt: derived.negativePrompt,
      }));
      setMessage("Derived distinct First & Last Frame prompts from shared shot context.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to derive prompts.");
    } finally {
      setBusyAction(null);
    }
  };

  const handleGenerateFrame = async (frameType: FrameType) => {
    if (!shotId.trim()) {
      setError("Enter a valid Shot ID first.");
      return;
    }
    setBusyAction(frameType);
    setError(null);
    setMessage(null);
    try {
      const prompt =
        frameType === "first" ? config.firstFramePrompt ?? "" : config.lastFramePrompt ?? "";
      await generateFrameImage(shotId.trim(), {
        frameType,
        modelId: (config.imageModelName as ImageModelFamily | null) ?? "sdxl",
        promptOverride: prompt.trim() || undefined,
        negativePromptOverride: config.imageNegativePrompt ?? undefined,
        width: config.imageWidth ?? undefined,
        height: config.imageHeight ?? undefined,
        seed: config.imageSeed ?? undefined,
        steps: config.imageSteps ?? undefined,
        cfgScale: config.imageCfgScale ?? undefined,
      });
      setMessage(`Generated ${frameType} frame. Review and approve before video generation.`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : `Failed to generate ${frameType} frame.`);
    } finally {
      setBusyAction(null);
    }
  };

  const handleUploadReplacement = async (
    frameType: FrameType,
    event: ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0];
    if (!file || !shotId.trim()) return;
    setBusyAction(`upload-${frameType}`);
    setError(null);
    setMessage(null);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error("Failed to read selected image file."));
        reader.readAsDataURL(file);
      });
      await uploadReplacementFrame(shotId.trim(), {
        frameType,
        imageBase64: dataUrl,
        filename: file.name,
        approve: true,
      });
      setMessage(`Uploaded replacement ${frameType} frame (${file.name}).`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : `Failed to upload ${frameType} frame.`);
    } finally {
      setBusyAction(null);
      event.target.value = "";
    }
  };

  const handleApproveOrSelect = async (generationId: string, approve: boolean) => {
    if (!shotId.trim()) return;
    setBusyAction("approve");
    setError(null);
    try {
      await activateFrameGeneration(shotId.trim(), generationId, approve);
      setMessage(approve ? "Frame approved and set active." : "Active frame switched.");
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update active frame.");
    } finally {
      setBusyAction(null);
    }
  };

  const handleRunVideoWithApprovedFrames = async () => {
    if (!shotId.trim()) return;
    setBusyAction("pipeline");
    setError(null);
    setMessage(null);
    try {
      await runSequentialShotPipeline(shotId.trim(), {
        runImages: false,
        runVideo: true,
        requireApprovedFrames: config.generateFrames,
      });
      setMessage("Sequential video generation completed using active frames.");
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Video generation failed.");
    } finally {
      setBusyAction(null);
    }
  };

  const selectedModel = status?.models.find(
    (m) => m.id === (config.imageModelName ?? status.defaultModelId),
  );

  const renderFramePanel = (
    frameType: FrameType,
    title: string,
    activeGen: ImageGenerationRecord | null,
    history: ImageGenerationRecord[],
  ) => {
    const promptValue =
      frameType === "first" ? config.firstFramePrompt ?? "" : config.lastFramePrompt ?? "";

    return (
      <div className="img-frame-card">
        <div className="img-frame-card__head">
          <h4>{title}</h4>
          {activeGen && (
            <span className={`img-badge ${activeGen.is_approved ? "is-approved" : "is-pending"}`}>
              {activeGen.is_approved ? "Approved" : "Pending Approval"}
            </span>
          )}
        </div>

        <textarea
          rows={3}
          placeholder={`Describe the ${frameType} frame...`}
          value={promptValue}
          onChange={(e) =>
            setConfig({
              ...config,
              [frameType === "first" ? "firstFramePrompt" : "lastFramePrompt"]: e.target.value,
            })
          }
          onBlur={() =>
            void saveConfig(
              frameType === "first"
                ? { firstFramePrompt: config.firstFramePrompt }
                : { lastFramePrompt: config.lastFramePrompt },
            )
          }
        />

        <div className="img-actions">
          <button
            type="button"
            disabled={busyAction !== null || !selectedModel?.installed || !selectedModel?.supportedByHardware}
            onClick={() => void handleGenerateFrame(frameType)}
          >
            {busyAction === frameType
              ? "Generating..."
              : activeGen
                ? `Regenerate ${frameType === "first" ? "First" : "Last"}`
                : `Generate ${frameType === "first" ? "First" : "Last"}`}
          </button>

          {activeGen && !activeGen.is_approved && (
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => void handleApproveOrSelect(activeGen.id, true)}
            >
              Approve
            </button>
          )}

          <label className="img-upload-btn">
            Upload Replacement
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={(e) => void handleUploadReplacement(frameType, e)}
              disabled={busyAction !== null}
            />
          </label>
        </div>

        {activeGen?.output_image_path ? (
          <div className="img-preview">
            <img
              src={getImageMediaUrl(activeGen.output_image_path)}
              alt={`${frameType} frame preview`}
            />
          </div>
        ) : (
          <div className="img-preview img-preview--empty">No {frameType} frame selected yet.</div>
        )}

        {history.length > 0 && (
          <label className="img-history-select">
            History ({history.length})
            <select
              value={activeGen?.id ?? ""}
              onChange={(e) => void handleApproveOrSelect(e.target.value, false)}
            >
              {history
                .filter((g) => g.status === "completed")
                .map((g) => (
                  <option key={g.id} value={g.id}>
                    {new Date(g.created_at).toLocaleTimeString()} — {g.model_name}
                    {g.is_approved ? " [Approved]" : ""}
                  </option>
                ))}
            </select>
          </label>
        )}
      </div>
    );
  };

  return (
    <section className="img-panel">
      <header className="img-panel__header">
        <div>
          <h2>Image Generation</h2>
          <p className="img-panel__subtitle">
            Optional First &amp; Last Frame generation before LTX-Video 2B (unloads before LTX loads).
          </p>
        </div>
        <label className="img-toggle">
          <input
            type="checkbox"
            checked={config.generateFrames}
            onChange={(e) => void saveConfig({ generateFrames: e.target.checked })}
          />
          <strong>Generate First &amp; Last Frames</strong>
        </label>
      </header>

      {error && <div className="img-alert img-alert--error">{error}</div>}
      {message && <div className="img-alert img-alert--ok">{message}</div>}

      {!config.generateFrames ? (
        <p className="img-note">
          Disabled — using existing manual uploads or previous frames directly in LTX-Video.
        </p>
      ) : (
        <>
          <div className="img-settings-grid">
            <label>
              Model
              <select
                value={config.imageModelName ?? status?.defaultModelId ?? "sdxl"}
                onChange={(e) => {
                  const id = e.target.value as ImageModelFamily;
                  const profile = status?.models.find((m) => m.id === id);
                  void saveConfig({
                    imageModelName: id,
                    ...(profile
                      ? {
                          imageWidth: profile.defaultWidth,
                          imageHeight: profile.defaultHeight,
                          imageSteps: profile.defaultSteps,
                          imageCfgScale: profile.defaultCfgScale,
                        }
                      : {}),
                  });
                }}
              >
                {(status?.models ?? []).map((m) => (
                  <option key={m.id} value={m.id} disabled={!m.supportedByHardware}>
                    {m.label} — {m.installed ? "Installed" : "Not downloaded"} ({m.estimatedVramGb})
                  </option>
                ))}
              </select>
            </label>

            <label>
              Width
              <input
                type="number"
                step={8}
                min={64}
                value={config.imageWidth ?? 1024}
                onChange={(e) => setConfig({ ...config, imageWidth: Number(e.target.value) })}
                onBlur={() => void saveConfig({ imageWidth: config.imageWidth })}
              />
            </label>

            <label>
              Height
              <input
                type="number"
                step={8}
                min={64}
                value={config.imageHeight ?? 1024}
                onChange={(e) => setConfig({ ...config, imageHeight: Number(e.target.value) })}
                onBlur={() => void saveConfig({ imageHeight: config.imageHeight })}
              />
            </label>

            <label>
              Seed
              <input
                type="number"
                min={0}
                value={config.imageSeed ?? 42}
                onChange={(e) => setConfig({ ...config, imageSeed: Number(e.target.value) })}
                onBlur={() => void saveConfig({ imageSeed: config.imageSeed })}
              />
            </label>

            <label>
              Steps
              <input
                type="number"
                min={1}
                max={100}
                value={config.imageSteps ?? 25}
                onChange={(e) => setConfig({ ...config, imageSteps: Number(e.target.value) })}
                onBlur={() => void saveConfig({ imageSteps: config.imageSteps })}
              />
            </label>

            <label>
              CFG Scale
              <input
                type="number"
                step={0.5}
                min={0}
                max={20}
                value={config.imageCfgScale ?? 6.5}
                onChange={(e) => setConfig({ ...config, imageCfgScale: Number(e.target.value) })}
                onBlur={() => void saveConfig({ imageCfgScale: config.imageCfgScale })}
              />
            </label>
          </div>

          {selectedModel && (
            <p className="img-note">
              Checkpoint: <code>{selectedModel.checkpointName}</code> • {selectedModel.notes}
            </p>
          )}

          <label className="img-neg-prompt">
            Negative Prompt
            <input
              type="text"
              value={config.imageNegativePrompt ?? ""}
              onChange={(e) => setConfig({ ...config, imageNegativePrompt: e.target.value })}
              onBlur={() => void saveConfig({ imageNegativePrompt: config.imageNegativePrompt })}
            />
          </label>

          <div className="img-continuity-box">
            <button
              type="button"
              onClick={() => setShowContextBuilder((v) => !v)}
            >
              {showContextBuilder ? "Hide Continuity Prompt Builder" : "Derive First & Last Prompts from Shot Context"}
            </button>

            {showContextBuilder && (
              <div className="img-continuity-form">
                <input
                  placeholder="Core scene description (required)"
                  value={sceneDesc}
                  onChange={(e) => setSceneDesc(e.target.value)}
                />
                <input
                  placeholder="Character appearance"
                  value={character}
                  onChange={(e) => setCharacter(e.target.value)}
                />
                <input
                  placeholder="Clothing"
                  value={clothing}
                  onChange={(e) => setClothing(e.target.value)}
                />
                <input
                  placeholder="Lighting & weather"
                  value={lighting}
                  onChange={(e) => setLighting(e.target.value)}
                />
                <input
                  placeholder="Weather / atmosphere"
                  value={weather}
                  onChange={(e) => setWeather(e.target.value)}
                />
                <input
                  placeholder="Camera perspective & art direction"
                  value={camera}
                  onChange={(e) => setCamera(e.target.value)}
                />
                <input
                  placeholder="Art direction / color grading"
                  value={artDirection}
                  onChange={(e) => setArtDirection(e.target.value)}
                />
                <input
                  placeholder="Opening state (first frame action)"
                  value={firstAction}
                  onChange={(e) => setFirstAction(e.target.value)}
                />
                <input
                  placeholder="Closing state (plausible later state for last frame)"
                  value={lastOutcome}
                  onChange={(e) => setLastOutcome(e.target.value)}
                />
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={() => void handleDerivePrompts()}
                >
                  Generate Continuity Prompt Pair
                </button>
              </div>
            )}
          </div>

          <div className="img-frames-grid">
            {renderFramePanel("first", "First Frame", activeFirst, firstHistory)}
            {renderFramePanel("last", "Last Frame", activeLast, lastHistory)}
          </div>

          <div className="img-pipeline-bar">
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => void handleRunVideoWithApprovedFrames()}
            >
              {busyAction === "pipeline"
                ? "Running Sequential Video..."
                : "Proceed to LTX-Video Generation (Uses Approved Active Frames)"}
            </button>
          </div>
        </>
      )}
    </section>
  );
}

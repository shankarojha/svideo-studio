import { useCallback, useEffect, useMemo, useState } from "react";
import {
  generateShotAudio,
  generateShotSubtitles,
  getAudioMediaUrl,
  getAudioStatus,
  getShotAudioOverview,
  mixShotAudio,
  muxShotAudio,
  updateShotAudioConfig,
} from "../api/audio";
import type {
  AudioGenerationRecord,
  AudioSystemStatus,
  AudioTrackType,
  GeneratedSubtitlesResult,
  ShotAudioConfig,
  SubtitleMode,
} from "../types/audio";
import "./AudioPanel.css";

interface AudioPanelProps {
  shotId: string;
}

const DEFAULT_CONFIG: ShotAudioConfig = {
  generateAmbience: false,
  generateSfx: false,
  generateDialogue: false,
  generateMusic: false,
  ambiencePrompt: "",
  sfxPrompt: "",
  dialogueText: "",
  dialogueVoice: "af_heart",
  dialogueSpeed: 1.0,
  musicPrompt: "",
  audioVolume: 1.0,
  ambienceVolume: 0.6,
  sfxVolume: 0.8,
  dialogueVolume: 1.0,
  musicVolume: 0.4,
};

export function AudioPanel({ shotId }: AudioPanelProps) {
  const [status, setStatus] = useState<AudioSystemStatus | null>(null);
  const [config, setConfig] = useState<ShotAudioConfig>(DEFAULT_CONFIG);
  const [generations, setGenerations] = useState<AudioGenerationRecord[]>([]);
  const [busyTrack, setBusyTrack] = useState<string | null>(null);
  const [mixPreviewPath, setMixPreviewPath] = useState<string | null>(null);
  const [muxedVideoPath, setMuxedVideoPath] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [conditionOnVideo, setConditionOnVideo] = useState<boolean>(true);
  const [subtitleMode, setSubtitleMode] = useState<SubtitleMode>("soft");
  const [subtitles, setSubtitles] = useState<GeneratedSubtitlesResult | null>(null);

  const loadData = useCallback(async () => {
    setError(null);
    try {
      const sys = await getAudioStatus();
      setStatus(sys);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load audio status.");
    }

    if (!shotId.trim()) return;

    try {
      const overview = await getShotAudioOverview(shotId.trim());
      setConfig(overview.config);
      setGenerations(overview.generations);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load shot audio.");
    }
  }, [shotId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const latestByType = useMemo(() => {
    const map = new Map<AudioTrackType, AudioGenerationRecord>();
    for (const gen of generations) {
      if (gen.status === "completed" && gen.file_path && !map.has(gen.audio_type)) {
        map.set(gen.audio_type, gen);
      }
    }
    return map;
  }, [generations]);

  const saveConfig = async (patch: Partial<ShotAudioConfig>) => {
    const next = { ...config, ...patch };
    setConfig(next);
    if (!shotId.trim()) return;
    try {
      await updateShotAudioConfig(shotId.trim(), patch);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save audio settings.");
    }
  };

  const handleGenerate = async (audioType: AudioTrackType) => {
    if (!shotId.trim()) {
      setError("Enter a valid Shot ID first.");
      return;
    }
    setBusyTrack(audioType);
    setError(null);
    setMessage(null);
    try {
      const promptOverride =
        audioType === "ambience"
          ? config.ambiencePrompt ?? ""
          : audioType === "sfx"
            ? config.sfxPrompt ?? ""
            : audioType === "dialogue"
              ? config.dialogueText ?? ""
              : config.musicPrompt ?? "";

      await generateShotAudio(shotId.trim(), {
        audioType,
        promptOverride: promptOverride.trim() || undefined,
        voiceOverride: audioType === "dialogue" ? config.dialogueVoice ?? undefined : undefined,
        speedOverride: audioType === "dialogue" ? config.dialogueSpeed : undefined,
        conditionOnVideo: audioType === "ambience" || audioType === "sfx" ? conditionOnVideo : undefined,
      });

      setMessage(`${audioType} generated successfully.`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : `Failed to generate ${audioType}.`);
    } finally {
      setBusyTrack(null);
    }
  };

  const handleMix = async () => {
    if (!shotId.trim()) return;
    setBusyTrack("mix");
    setError(null);
    setMessage(null);
    try {
      const mixed = await mixShotAudio(shotId.trim());
      setMixPreviewPath(mixed.relativePath);
      setMessage(`Mixed ${mixed.trackCount} track(s) (${(mixed.durationMs / 1000).toFixed(2)}s).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to mix audio.");
    } finally {
      setBusyTrack(null);
    }
  };

  const handleGenerateSubtitles = async () => {
    if (!shotId.trim()) return;
    setBusyTrack("subtitles");
    setError(null);
    setMessage(null);
    try {
      const res = await generateShotSubtitles(shotId.trim(), {
        text: config.dialogueText ?? undefined,
      });
      setSubtitles(res);
      setMessage(`Generated ${res.cues.length} subtitle cue(s) (.srt & .vtt).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to generate subtitles.");
    } finally {
      setBusyTrack(null);
    }
  };

  const handleMux = async () => {
    if (!shotId.trim()) return;
    setBusyTrack("mux");
    setError(null);
    setMessage(null);
    try {
      const muxed = await muxShotAudio(shotId.trim(), {
        audioPath: mixPreviewPath ?? undefined,
        subtitlePath: subtitles?.relativeSrtPath,
        subtitleMode,
        autoGenerateSubtitles: true,
      });
      setMuxedVideoPath(muxed.relativePath);
      setMessage(
        `Combined audio with video (${(muxed.durationMs / 1000).toFixed(2)}s${
          muxed.subtitleMode && muxed.subtitleMode !== "none"
            ? `, subtitles: ${muxed.subtitleMode}`
            : ""
        }).`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to combine audio with video.");
    } finally {
      setBusyTrack(null);
    }
  };

  const modelMap = new Map((status?.models ?? []).map((m) => [m.id, m]));
  const mmaudio = modelMap.get("mmaudio");
  const kokoro = modelMap.get("kokoro");
  const acestep = modelMap.get("acestep");

  return (
    <section className="audio-panel">
      <header className="audio-panel__header">
        <div>
          <h2>Shot Audio Pipeline</h2>
          <p className="audio-panel__subtitle">
            Sequential ROCm GPU execution (video and audio models are never loaded simultaneously).
          </p>
        </div>
        <button type="button" onClick={() => void loadData()} disabled={busyTrack !== null}>
          Refresh Status
        </button>
      </header>

      {status && (
        <div className="audio-status-bar">
          <div>
            <strong>Loaded Model:</strong> {status.lifecycle.loadedModel ?? "none"} ({status.lifecycle.phase})
          </div>
          {status.memory && (
            <div>
              <strong>RAM:</strong> {status.memory.systemRamFreeMb} / {status.memory.systemRamTotalMb} MB free
              {status.memory.vramTotalMb !== null && (
                <>
                  {" "}• <strong>VRAM:</strong> {status.memory.vramFreeMb} / {status.memory.vramTotalMb} MB free
                </>
              )}
            </div>
          )}
          <div>
            <strong>GPU Strict:</strong> {status.requireGpu ? "ON (no CPU fallback)" : "OFF"}
          </div>
        </div>
      )}

      {error && <div className="audio-alert audio-alert--error">{error}</div>}
      {message && <div className="audio-alert audio-alert--ok">{message}</div>}

      {/* Ambience & SFX (MMAudio) */}
      <div className="audio-card">
        <div className="audio-card__head">
          <h3>Ambience &amp; SFX (MMAudio)</h3>
          <span className={`audio-badge ${mmaudio?.available ? "is-ready" : "is-off"}`}>
            {mmaudio?.available ? "Ready" : "Not configured"}
          </span>
        </div>
        {mmaudio?.reason && <p className="audio-note">{mmaudio.reason}</p>}

        <label className="audio-inline-check">
          <input
            type="checkbox"
            checked={conditionOnVideo}
            onChange={(e) => setConditionOnVideo(e.target.checked)}
          />
          Condition audio on the shot&apos;s generated video when available
        </label>

        <div className="audio-grid-2">
          <div className="audio-track">
            <label className="audio-inline-check">
              <input
                type="checkbox"
                checked={config.generateAmbience}
                onChange={(e) => void saveConfig({ generateAmbience: e.target.checked })}
              />
              Enable Ambience
            </label>
            <textarea
              rows={3}
              placeholder="Wind blowing through dense pine trees, eerie nighttime atmosphere..."
              value={config.ambiencePrompt ?? ""}
              onChange={(e) => setConfig({ ...config, ambiencePrompt: e.target.value })}
              onBlur={() => void saveConfig({ ambiencePrompt: config.ambiencePrompt })}
            />
            <div className="audio-actions">
              <button
                type="button"
                disabled={busyTrack !== null || !mmaudio?.available}
                onClick={() => void handleGenerate("ambience")}
              >
                {busyTrack === "ambience"
                  ? "Generating..."
                  : latestByType.has("ambience")
                    ? "Regenerate Ambience"
                    : "Generate Ambience"}
              </button>
            </div>
            {latestByType.get("ambience")?.file_path && (
              <audio
                controls
                src={getAudioMediaUrl(latestByType.get("ambience")!.file_path!)}
              />
            )}
          </div>

          <div className="audio-track">
            <label className="audio-inline-check">
              <input
                type="checkbox"
                checked={config.generateSfx}
                onChange={(e) => void saveConfig({ generateSfx: e.target.checked })}
              />
              Enable SFX
            </label>
            <textarea
              rows={3}
              placeholder="Distant footsteps on wet gravel, rustling leaves..."
              value={config.sfxPrompt ?? ""}
              onChange={(e) => setConfig({ ...config, sfxPrompt: e.target.value })}
              onBlur={() => void saveConfig({ sfxPrompt: config.sfxPrompt })}
            />
            <div className="audio-actions">
              <button
                type="button"
                disabled={busyTrack !== null || !mmaudio?.available}
                onClick={() => void handleGenerate("sfx")}
              >
                {busyTrack === "sfx"
                  ? "Generating..."
                  : latestByType.has("sfx")
                    ? "Regenerate SFX"
                    : "Generate SFX"}
              </button>
            </div>
            {latestByType.get("sfx")?.file_path && (
              <audio
                controls
                src={getAudioMediaUrl(latestByType.get("sfx")!.file_path!)}
              />
            )}
          </div>
        </div>
      </div>

      {/* Dialogue & Narration (Kokoro TTS) */}
      <div className="audio-card">
        <div className="audio-card__head">
          <h3>Dialogue &amp; Narration (Kokoro TTS)</h3>
          <span className={`audio-badge ${kokoro?.available ? "is-ready" : "is-off"}`}>
            {kokoro?.available ? "Ready" : "Not configured"}
          </span>
        </div>
        {kokoro?.reason && <p className="audio-note">{kokoro.reason}</p>}
        <p className="audio-note">
          Supported languages: {(status?.kokoroSupportedLanguages ?? []).join(", ") || "en-US, en-GB, hi, es, fr, it, pt-BR, ja, zh"} (Bengali is not natively supported).
        </p>

        <label className="audio-inline-check">
          <input
            type="checkbox"
            checked={config.generateDialogue}
            onChange={(e) => void saveConfig({ generateDialogue: e.target.checked })}
          />
          Enable Dialogue / Narration
        </label>

        <textarea
          rows={3}
          placeholder="Enter narration or character dialogue..."
          value={config.dialogueText ?? ""}
          onChange={(e) => setConfig({ ...config, dialogueText: e.target.value })}
          onBlur={() => void saveConfig({ dialogueText: config.dialogueText })}
        />

        <div className="audio-row">
          <label>
            Voice
            <select
              value={config.dialogueVoice ?? "af_heart"}
              onChange={(e) => void saveConfig({ dialogueVoice: e.target.value })}
            >
              {(status?.kokoroVoices ?? []).map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name} ({v.language})
                </option>
              ))}
            </select>
          </label>
          <label>
            Speed ({config.dialogueSpeed.toFixed(2)}x)
            <input
              type="range"
              min="0.5"
              max="2.0"
              step="0.05"
              value={config.dialogueSpeed}
              onChange={(e) => setConfig({ ...config, dialogueSpeed: Number(e.target.value) })}
              onMouseUp={() => void saveConfig({ dialogueSpeed: config.dialogueSpeed })}
            />
          </label>
        </div>

        <div className="audio-actions">
          <button
            type="button"
            disabled={busyTrack !== null || !kokoro?.available}
            onClick={() => void handleGenerate("dialogue")}
          >
            {busyTrack === "dialogue"
              ? "Generating..."
              : latestByType.has("dialogue")
                ? "Regenerate Dialogue"
                : "Generate Dialogue"}
          </button>
          <button
            type="button"
            disabled={busyTrack !== null || !(config.dialogueText ?? "").trim()}
            onClick={() => void handleGenerateSubtitles()}
          >
            {busyTrack === "subtitles" ? "Generating Subtitles..." : "Generate Subtitles (.srt/.vtt)"}
          </button>
        </div>
        {latestByType.get("dialogue")?.file_path && (
          <audio
            controls
            src={getAudioMediaUrl(latestByType.get("dialogue")!.file_path!)}
          />
        )}
        {subtitles && (
          <div className="audio-preview">
            <strong>Subtitles ({subtitles.cues.length} cues):</strong>{" "}
            <a
              href={getAudioMediaUrl(subtitles.relativeSrtPath)}
              download="subtitles.srt"
            >
              Download .srt
            </a>{" "}
            |{" "}
            <a
              href={getAudioMediaUrl(subtitles.relativeVttPath)}
              download="subtitles.vtt"
            >
              Download .vtt
            </a>
            <pre className="audio-note" style={{ whiteSpace: "pre-wrap", marginTop: 6 }}>
              {subtitles.srtContent}
            </pre>
          </div>
        )}
      </div>

      {/* Background Music (Optional ACE-Step 1.5) */}
      <div className="audio-card">
        <div className="audio-card__head">
          <h3>Background Music (ACE-Step 1.5 — Optional)</h3>
          <span className={`audio-badge ${acestep?.available ? "is-ready" : "is-off"}`}>
            {acestep?.available ? "Ready" : "Optional / Disabled"}
          </span>
        </div>
        {acestep?.reason && <p className="audio-note">{acestep.reason}</p>}

        <label className="audio-inline-check">
          <input
            type="checkbox"
            checked={config.generateMusic}
            onChange={(e) => void saveConfig({ generateMusic: e.target.checked })}
          />
          Enable Background Music
        </label>

        <textarea
          rows={2}
          placeholder="Subtle folk horror drone, low cello, misty tension..."
          value={config.musicPrompt ?? ""}
          onChange={(e) => setConfig({ ...config, musicPrompt: e.target.value })}
          onBlur={() => void saveConfig({ musicPrompt: config.musicPrompt })}
        />
        <div className="audio-actions">
          <button
            type="button"
            disabled={busyTrack !== null || !acestep?.available}
            onClick={() => void handleGenerate("music")}
          >
            {busyTrack === "music"
              ? "Generating..."
              : latestByType.has("music")
                ? "Regenerate Music"
                : "Generate Music"}
          </button>
        </div>
        {latestByType.get("music")?.file_path && (
          <audio
            controls
            src={getAudioMediaUrl(latestByType.get("music")!.file_path!)}
          />
        )}
      </div>

      {/* Mixing & Final Combine */}
      <div className="audio-card">
        <h3>Audio Mixing &amp; Combine</h3>
        <div className="audio-mix-grid">
          {(
            [
              ["audioVolume", "Master"],
              ["ambienceVolume", "Ambience"],
              ["sfxVolume", "SFX"],
              ["dialogueVolume", "Dialogue"],
              ["musicVolume", "Music"],
            ] as const
          ).map(([key, label]) => (
            <label key={key}>
              {label}: {Math.round(config[key] * 100)}%
              <input
                type="range"
                min="0"
                max="2"
                step="0.05"
                value={config[key]}
                onChange={(e) => setConfig({ ...config, [key]: Number(e.target.value) })}
                onMouseUp={() => void saveConfig({ [key]: config[key] })}
              />
            </label>
          ))}
        </div>

        <div className="audio-row">
          <label>
            Subtitle Mode on Combine
            <select
              value={subtitleMode}
              onChange={(e) => setSubtitleMode(e.target.value as SubtitleMode)}
            >
              <option value="soft">Soft MP4 Subtitle Track (Stream Copy)</option>
              <option value="burn">Burned-in Subtitles (Re-encode)</option>
              <option value="none">No Subtitles</option>
            </select>
          </label>
        </div>

        <div className="audio-actions">
          <button type="button" disabled={busyTrack !== null} onClick={() => void handleMix()}>
            {busyTrack === "mix" ? "Mixing..." : "Mix & Preview Audio"}
          </button>
          <button type="button" disabled={busyTrack !== null} onClick={() => void handleMux()}>
            {busyTrack === "mux"
              ? "Combining..."
              : subtitleMode === "burn"
                ? "Combine Audio + Burn Subtitles"
                : "Combine Audio with Video (Copy Stream)"}
          </button>
        </div>

        {mixPreviewPath && (
          <div className="audio-preview">
            <strong>Combined Audio Preview:</strong>
            <audio controls src={getAudioMediaUrl(mixPreviewPath)} />
          </div>
        )}
        {muxedVideoPath && (
          <div className="audio-preview">
            <strong>Final Video with Audio:</strong>
            <video controls src={getAudioMediaUrl(muxedVideoPath)} width="360" />
          </div>
        )}
      </div>
    </section>
  );
}

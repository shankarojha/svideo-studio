import { useCallback, useEffect, useState } from "react";
import {
  createProject,
  createShot,
  getProjects,
  getShotsByProject,
  type ProjectRecord,
  type ShotRecord,
} from "../api/studio";
import "./ProjectShotSelector.css";

interface ProjectShotSelectorProps {
  shotId: string;
  onSelectShot: (shotId: string) => void;
}

export function ProjectShotSelector({
  shotId,
  onSelectShot,
}: ProjectShotSelectorProps) {
  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState("");
  const [shots, setShots] = useState<ShotRecord[]>([]);
  const [showNewProject, setShowNewProject] = useState(false);
  const [showNewShot, setShowNewShot] = useState(false);

  const [newProjectName, setNewProjectName] = useState("");
  const [newProjectMode, setNewProjectMode] = useState<"i2v" | "fflf">("i2v");

  const [newShotNumber, setNewShotNumber] = useState(1);
  const [newShotPrompt, setNewShotPrompt] = useState("");
  const [newShotDuration, setNewShotDuration] = useState(3);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadProjects = useCallback(async () => {
    setError(null);
    try {
      const list = await getProjects();
      setProjects(list);
      setSelectedProjectId((prev) =>
        prev && list.some((p) => p.id === prev) ? prev : (list[0]?.id ?? ""),
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not load projects (is Express server running on port 4000?).",
      );
    }
  }, []);

  const loadShots = useCallback(
    async (projectId: string) => {
      if (!projectId) {
        setShots([]);
        onSelectShot("");
        return;
      }
      setError(null);
      try {
        const list = await getShotsByProject(projectId);
        setShots(list);
        const maxNum = list.reduce((m, s) => Math.max(m, s.shot_number), 0);
        setNewShotNumber(maxNum + 1);
        if (list.length > 0) {
          const keepCurrent = list.some((s) => s.id === shotId);
          if (!keepCurrent) {
            onSelectShot(list[0]!.id);
          }
        } else {
          onSelectShot("");
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to load shots.");
      }
    },
    [onSelectShot, shotId],
  );

  useEffect(() => {
    void loadProjects();
  }, [loadProjects]);

  useEffect(() => {
    void loadShots(selectedProjectId);
  }, [selectedProjectId, loadShots]);

  const handleCreateProject = async () => {
    if (!newProjectName.trim()) {
      setError("Project name is required.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const created = await createProject({
        name: newProjectName.trim(),
        default_video_mode: newProjectMode,
      });
      setProjects((prev) => [created, ...prev]);
      setSelectedProjectId(created.id);
      setNewProjectName("");
      setShowNewProject(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create project.");
    } finally {
      setBusy(false);
    }
  };

  const handleCreateShot = async () => {
    if (!selectedProjectId) {
      setError("Select or create a project first.");
      return;
    }
    if (!newShotPrompt.trim()) {
      setError("Shot video prompt is required.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const project = projects.find((p) => p.id === selectedProjectId);
      const created = await createShot({
        project_id: selectedProjectId,
        shot_number: newShotNumber,
        video_prompt: newShotPrompt.trim(),
        duration_seconds: newShotDuration,
        video_mode: project?.default_video_mode ?? "i2v",
      });
      await loadShots(selectedProjectId);
      onSelectShot(created.id);
      setNewShotPrompt("");
      setShowNewShot(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create shot.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="selector-card">
      <div className="selector-row">
        <label className="selector-field">
          Project
          <div className="selector-inline">
            <select
              value={selectedProjectId}
              onChange={(e) => setSelectedProjectId(e.target.value)}
            >
              {projects.length === 0 ? (
                <option value="">No projects yet</option>
              ) : (
                projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.default_video_mode})
                  </option>
                ))
              )}
            </select>
            <button
              type="button"
              onClick={() => setShowNewProject((v) => !v)}
              disabled={busy}
            >
              {showNewProject ? "Cancel" : "+ New Project"}
            </button>
          </div>
        </label>

        <label className="selector-field">
          Shot
          <div className="selector-inline">
            <select
              value={shotId}
              onChange={(e) => onSelectShot(e.target.value)}
              disabled={!selectedProjectId}
            >
              {shots.length === 0 ? (
                <option value="">No shots in project</option>
              ) : (
                shots.map((s) => (
                  <option key={s.id} value={s.id}>
                    Shot #{s.shot_number} ({s.duration_seconds}s) —{" "}
                    {(s.video_prompt ?? "Untitled").slice(0, 42)}
                  </option>
                ))
              )}
            </select>
            <button
              type="button"
              onClick={() => setShowNewShot((v) => !v)}
              disabled={busy || !selectedProjectId}
            >
              {showNewShot ? "Cancel" : "+ New Shot"}
            </button>
          </div>
        </label>

        <button
          type="button"
          onClick={() => void loadProjects()}
          disabled={busy}
          className="selector-refresh"
        >
          Refresh
        </button>
      </div>

      {error && <div className="selector-error">{error}</div>}

      {showNewProject && (
        <div className="selector-create-box">
          <input
            type="text"
            placeholder="Project name (e.g. Dow Hill Short)"
            value={newProjectName}
            onChange={(e) => setNewProjectName(e.target.value)}
          />
          <select
            value={newProjectMode}
            onChange={(e) => setNewProjectMode(e.target.value as "i2v" | "fflf")}
          >
            <option value="i2v">Default mode: I2V</option>
            <option value="fflf">Default mode: FFLF</option>
          </select>
          <button
            type="button"
            onClick={() => void handleCreateProject()}
            disabled={busy}
          >
            Create Project
          </button>
        </div>
      )}

      {showNewShot && (
        <div className="selector-create-box">
          <input
            type="number"
            min={1}
            value={newShotNumber}
            onChange={(e) => setNewShotNumber(Number(e.target.value))}
            style={{ width: "85px" }}
            title="Shot number"
          />
          <input
            type="number"
            min={1}
            step={0.5}
            value={newShotDuration}
            onChange={(e) => setNewShotDuration(Number(e.target.value))}
            style={{ width: "90px" }}
            title="Duration (seconds)"
          />
          <input
            type="text"
            placeholder="Shot video prompt..."
            value={newShotPrompt}
            onChange={(e) => setNewShotPrompt(e.target.value)}
            style={{ flex: 1, minWidth: "220px" }}
          />
          <button
            type="button"
            onClick={() => void handleCreateShot()}
            disabled={busy}
          >
            Create Shot
          </button>
        </div>
      )}

      {shotId && (
        <div className="selector-active-id">
          Active Shot ID: <code>{shotId}</code>
        </div>
      )}
    </section>
  );
}

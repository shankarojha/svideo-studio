import { useState } from "react";
import { AudioPanel } from "./components/AudioPanel";
import { ImageGenerationPanel } from "./components/ImageGenerationPanel";
import "./App.css";

function App() {
  const [shotId, setShotId] = useState("");

  return (
    <main style={{ padding: "1rem", maxWidth: "980px", margin: "0 auto" }}>
      <header style={{ marginBottom: "1rem", textAlign: "left" }}>
        <h1 style={{ marginBottom: "0.25rem" }}>SVideo Studio</h1>
        <p style={{ margin: 0, opacity: 0.8 }}>
          Frame Generation &rarr; LTX-Video 2B Distilled &rarr; Modular Audio Pipeline
        </p>
      </header>

      <div style={{ marginBottom: "1rem", textAlign: "left" }}>
        <label style={{ display: "flex", flexDirection: "column", gap: "0.35rem", maxWidth: "460px" }}>
          Shot ID (UUID)
          <input
            type="text"
            placeholder="Paste a shot UUID to edit frames, video, and audio..."
            value={shotId}
            onChange={(e) => setShotId(e.target.value)}
            style={{ padding: "0.5rem", borderRadius: "6px" }}
          />
        </label>
      </div>

      <ImageGenerationPanel shotId={shotId} />
      <AudioPanel shotId={shotId} />
    </main>
  );
}

export default App;

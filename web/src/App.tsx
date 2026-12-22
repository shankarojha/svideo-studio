import { useState } from "react";
import { AudioPanel } from "./components/AudioPanel";
import { ImageGenerationPanel } from "./components/ImageGenerationPanel";
import { ProjectShotSelector } from "./components/ProjectShotSelector";
import { VideoGenerationPanel } from "./components/VideoGenerationPanel";
import "./App.css";

function App() {
  const [shotId, setShotId] = useState("");

  return (
    <main style={{ padding: "1rem", maxWidth: "980px", margin: "0 auto" }}>
      <header style={{ marginBottom: "1rem", textAlign: "left" }}>
        <h1 style={{ marginBottom: "0.25rem" }}>SVideo Studio</h1>
        <p style={{ margin: 0, opacity: 0.8 }}>
          Frame Generation &rarr; Video (LTX-Video 2B / Wan 2.2 TI2V-5B) &rarr; Modular Audio Pipeline
        </p>
      </header>

      <ProjectShotSelector shotId={shotId} onSelectShot={setShotId} />
      <ImageGenerationPanel shotId={shotId} />
      <VideoGenerationPanel shotId={shotId} />
      <AudioPanel shotId={shotId} />
    </main>
  );
}

export default App;

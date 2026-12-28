"use client";

import { useState } from "react";

export default function AssembleButton({ projectId }: { projectId: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [videoUrl, setVideoUrl] = useState("");

  async function assemble() {
    if (!window.confirm("All scene videos and Tamil audio files will be combined into one final video. Continue?")) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/projects/${projectId}/assemble`, { method: "POST" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Final assembly failed.");
      setVideoUrl(data.videoUrl || "");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Final assembly failed.");
    } finally {
      setBusy(false);
    }
  }

  return <div style={{ display: "grid", gap: 9, marginTop: 12 }}>
    <button className="btn primary" type="button" onClick={assemble} disabled={busy}>{busy ? "Assembling final video…" : "Confirm & assemble final video"}</button>
    {error && <p className="error">{error}</p>}
    {videoUrl && <video controls preload="metadata" src={videoUrl} style={{ width: "100%", borderRadius: 12 }} />}
  </div>;
}

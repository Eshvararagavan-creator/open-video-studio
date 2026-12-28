"use client";

import { useEffect, useState } from "react";

export default function SpeechButton({ projectId, sceneId }: { projectId: string; sceneId: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [audioUrl, setAudioUrl] = useState("");
  useEffect(() => { let active = true; fetch("/api/projects/" + projectId + "/scenes/" + sceneId + "/speech").then(r => r.ok ? r.json() : null).then(d => { if (active && d?.audioUrl) setAudioUrl(d.audioUrl); }).catch(() => {}); return () => { active = false; }; }, [projectId, sceneId]);
  async function generate() {
    setBusy(true); setError(""); setAudioUrl("");
    try {
      const response = await fetch("/api/projects/" + projectId + "/scenes/" + sceneId + "/speech", { method: "POST" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not generate voice.");
      setAudioUrl(data.audioUrl);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Voice generation failed.");
    } finally { setBusy(false); }
  }
  return <div style={{ display: "grid", gap: 9, marginTop: 12 }}>
    <button className="btn" type="button" onClick={generate} disabled={busy}>{busy ? "Generating Tamil voice…" : "Generate Tamil voice"}</button>
    {error && <p className="error">{error}</p>}
    {audioUrl && <audio controls preload="none" src={audioUrl} style={{ width: "100%" }} />}
  </div>;
}
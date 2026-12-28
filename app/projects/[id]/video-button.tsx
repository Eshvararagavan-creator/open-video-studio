"use client";

import { useEffect, useState } from "react";

export default function VideoButton({ projectId, sceneId, durationSeconds }: { projectId: string; sceneId: string; durationSeconds: number | null }) {
  const [busy, setBusy] = useState(false);
  const [jobId, setJobId] = useState("");
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [videoUrl, setVideoUrl] = useState("");
  const duration = Math.max(3, Math.min(45, Math.round(durationSeconds || 5)));
  const estimated = (duration * 0.066).toFixed(2);
  useEffect(() => { let active = true; fetch("/api/projects/" + projectId + "/scenes/" + sceneId + "/video", { cache: "no-store" }).then(r => r.ok ? r.json() : null).then(d => { if (!active || !d) return; if (d.jobId) setJobId(d.jobId); if (d.status) setStatus(d.status); if (d.videoUrl) setVideoUrl(d.videoUrl); }).catch(() => {}); return () => { active = false; }; }, [projectId, sceneId]);

  async function start() {
    if (!window.confirm("Generate a " + duration + " second 480p draft? Estimated model charge: $" + estimated + " USD. Actual charges may vary. Continue?")) return;
    setBusy(true); setError(""); setVideoUrl("");
    try {
      const response = await fetch("/api/projects/" + projectId + "/scenes/" + sceneId + "/video", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ resolution: "480p" })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not submit video job.");
      setJobId(data.jobId); setStatus("queued");
    } catch (e) { setError(e instanceof Error ? e.message : "Video generation failed."); }
    finally { setBusy(false); }
  }

  async function check() {
    if (!jobId) return;
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/projects/" + projectId + "/scenes/" + sceneId + "/video?jobId=" + encodeURIComponent(jobId), { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not check video status.");
      setStatus(data.status);
      if (data.videoUrl) setVideoUrl(data.videoUrl);
      if (data.error) setError(data.error);
    } catch (e) { setError(e instanceof Error ? e.message : "Could not check status."); }
    finally { setBusy(false); }
  }

  return <div style={{ display: "grid", gap: 9, marginTop: 12 }}>
    {!jobId ? <button className="btn" type="button" onClick={start} disabled={busy}>{busy ? "Submitting…" : "Generate 480p video · est. $" + estimated}</button> : <button className="btn" type="button" onClick={check} disabled={busy}>{busy ? "Checking…" : "Check video status · " + status}</button>}
    {error && <p className="error">{error}</p>}
    {videoUrl && <video controls preload="metadata" src={videoUrl} style={{ width: "100%", borderRadius: 12 }} />}
    {jobId && !videoUrl && <p className="muted">Your clip is in the provider queue. Check again in a little while.</p>}
  </div>;
}
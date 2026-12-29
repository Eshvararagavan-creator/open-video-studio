"use client";

import { useEffect, useRef, useState } from "react";

export default function VideoButton({ projectId, sceneId, durationSeconds }: { projectId: string; sceneId: string; durationSeconds: number | null }) {
  const [busy, setBusy] = useState(false);
  const [jobId, setJobId] = useState("");
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [videoUrl, setVideoUrl] = useState("");
  const duration = Math.max(3, Math.min(45, Math.round(durationSeconds || 5)));
  const estimated = (duration * 0.066).toFixed(2);
  const polling = useRef(false);

  useEffect(() => {
    let active = true;
    fetch("/api/projects/" + projectId + "/scenes/" + sceneId + "/video", { cache: "no-store" })
      .then(r => r.ok ? r.json() : null)
      .then(d => {
        if (!active || !d) return;
        if (d.jobId) setJobId(d.jobId);
        if (d.status) setStatus(d.status);
        if (d.videoUrl) setVideoUrl(d.videoUrl);
      })
      .catch(() => {});
    return () => { active = false; };
  }, [projectId, sceneId]);

  // Auto-check status every 8s while a job is running, so the user never has
  // to keep tapping "Check video status". Stops automatically when finished.
  useEffect(() => {
    if (!jobId || videoUrl || status === "completed" || status === "failed") return;
    let cancelled = false;
    const timer = window.setInterval(async () => {
      if (cancelled || polling.current) return;
      polling.current = true;
      try {
        const response = await fetch("/api/projects/" + projectId + "/scenes/" + sceneId + "/video?jobId=" + encodeURIComponent(jobId), { cache: "no-store" });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Could not check video status.");
        setStatus(data.status);
        if (data.videoUrl) setVideoUrl(data.videoUrl);
        if (data.error) setError(data.error);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Could not check status.");
      } finally {
        polling.current = false;
      }
    }, 8000);
    return () => { cancelled = true; window.clearInterval(timer); };
  }, [jobId, videoUrl, status, projectId, sceneId]);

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

  const running = !!jobId && !videoUrl && status !== "completed" && status !== "failed";
  return <div style={{ display: "grid", gap: 9, marginTop: 12 }}>
    {!jobId
      ? <button className="btn" type="button" onClick={start} disabled={busy}>{busy ? "Submitting…" : "Generate 480p video · est. $" + estimated}</button>
      : videoUrl
        ? null
        : <button className="btn" type="button" onClick={check} disabled={busy}>{busy ? "Checking…" : running ? "Checking automatically · " + (status || "queued") : "Check video status · " + status}</button>}
    {error && <p className="error">{error}</p>}
    {videoUrl && <video controls preload="metadata" src={videoUrl} style={{ width: "100%", borderRadius: 12 }} />}
    {jobId && !videoUrl && <p className="muted">Your clip is in the provider queue. Status updates automatically — no need to tap repeatedly.</p>}
  </div>;
}

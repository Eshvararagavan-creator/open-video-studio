"use client";

import { useEffect, useRef, useState } from "react";
import AssembleButton from "./assemble-button";

type Scene = { id: string; scene_number: number; duration_seconds?: number | null };
type Props = { projectId: string; scenes: Scene[] };

function readSession(key: string): string | null {
  try { return window.sessionStorage.getItem(key); } catch { return null; }
}
function writeSession(key: string, value: string) {
  try { window.sessionStorage.setItem(key, value); } catch { /* Browser storage is optional. */ }
}

export default function AutoProduction({ projectId, scenes }: Props) {
  const [status, setStatus] = useState("Review the estimated cost before starting batch production.");
  const [current, setCurrent] = useState(0);
  const [error, setError] = useState("");
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const started = useRef(false);

  const estimatedUsd = scenes.reduce((sum, scene) => {
    const seconds = Math.max(3, Math.min(45, Math.round(scene.duration_seconds || 5)));
    return sum + seconds * 0.066;
  }, 0);

  useEffect(() => {
    const key = "open-video-studio:auto-production:" + projectId;
    if (readSession(key) === "complete") {
      setCurrent(scenes.length);
      setStatus("All scene video and narration files are ready for review.");
      setReady(true);
    }
  }, [projectId, scenes.length]);

  async function readJson(response: Response) {
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(typeof data.error === "string" ? data.error : "The production service returned an error.");
    }
    return data;
  }

  async function runProduction() {
    if (started.current || busy || !scenes.length) return;

    const key = "open-video-studio:auto-production:" + projectId;
    const confirmed = window.confirm(
      "Batch production will generate every scene at 480p. Estimated video-model charge: $" +
      estimatedUsd.toFixed(2) +
      " USD, based on the current $0.066/second estimate. Voice generation may have separate charges. Actual provider pricing can vary. Continue?"
    );
    if (!confirmed) return;

    started.current = true;
    setBusy(true);
    setError("");
    writeSession(key, "started");

    try {
      for (let index = 0; index < scenes.length; index += 1) {
        const scene = scenes[index];
        setCurrent(index + 1);

        // Reuse an existing clip or active job when resuming production.
        let state = await readJson(await fetch(
          `/api/projects/${projectId}/scenes/${scene.id}/video`,
          { cache: "no-store" }
        ));

        let jobId = state.jobId as string | undefined;
        let completed = state.status === "completed" && !!state.videoUrl;

        if (!completed && (!jobId || !["submitting", "queued", "generating"].includes(state.status))) {
          setStatus("Submitting video for scene " + scene.scene_number + "…");
          try {
            const submitted = await readJson(await fetch(
              `/api/projects/${projectId}/scenes/${scene.id}/video`,
              {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ resolution: "480p" })
              }
            ));
            jobId = submitted.jobId;
          } catch (reason) {
            // If another request already started this scene, inspect its job before stopping.
            state = await readJson(await fetch(
              `/api/projects/${projectId}/scenes/${scene.id}/video`,
              { cache: "no-store" }
            ));
            if (!state.jobId) throw reason;
            jobId = state.jobId;
          }
        }

        let attempts = 0;
        while (!completed && jobId && attempts < 90) {
          attempts += 1;
          setStatus("Generating video for scene " + scene.scene_number + "…");
          await new Promise(resolve => window.setTimeout(resolve, 5000));

          const poll = await readJson(await fetch(
            `/api/projects/${projectId}/scenes/${scene.id}/video?jobId=${encodeURIComponent(jobId)}`,
            { cache: "no-store" }
          ));

          if (poll.status === "failed") {
            throw new Error(poll.error || "Video generation failed for scene " + scene.scene_number + ".");
          }
          completed = poll.status === "completed";
        }

        if (!completed) {
          throw new Error("Video generation is taking longer than expected. Your completed assets are saved; run batch production again later to resume.");
        }

        // Do not create a duplicate narration file if this scene already has audio.
        const speechState = await readJson(await fetch(
          `/api/projects/${projectId}/scenes/${scene.id}/speech`,
          { cache: "no-store" }
        ));

        if (!speechState.audioUrl) {
          setStatus("Generating narration for scene " + scene.scene_number + "…");
          await readJson(await fetch(
            `/api/projects/${projectId}/scenes/${scene.id}/speech`,
            { method: "POST" }
          ));
        }
      }

      writeSession(key, "complete");
      setStatus("All scene video and narration files are ready for review.");
      setReady(true);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Automatic generation failed.");
      setStatus("Generation paused — completed assets are saved.");
      writeSession(key, "paused");
      started.current = false;
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel">
      <h2>Batch production</h2>
      <p className="muted">{status}</p>
      <p className="tag">Scene {Math.min(current, scenes.length)} of {scenes.length}</p>
      <p className="muted">
        Estimated video-model cost: ${estimatedUsd.toFixed(2)} USD at the current 480p estimate.
        Voice usage may be billed separately.
      </p>
      {error && <p className="error" role="alert">{error}</p>}
      {!ready && (
        <button className="btn primary" type="button" onClick={runProduction} disabled={busy}>
          {busy ? "Producing scenes…" : error ? "Resume batch production" : "Start batch production"}
        </button>
      )}
      {ready && (
        <>
          <p className="notice">Review the generated clips and narration before final assembly.</p>
          <AssembleButton projectId={projectId} />
        </>
      )}
    </section>
  );
}

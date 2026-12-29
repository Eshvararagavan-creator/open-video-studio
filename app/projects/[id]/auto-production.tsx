"use client";

import { useRef, useState } from "react";
import AssembleButton from "./assemble-button";

type Scene = {
  id: string;
  scene_number: number;
  duration_seconds?: number | null;
};
type Props = { projectId: string; scenes: Scene[] };
type ApiData = Record<string, unknown> & {
  error?: string;
  status?: string;
  jobId?: string | null;
  videoUrl?: string;
  audioUrl?: string | null;
};

const wait = (ms: number) => new Promise((resolve) => window.setTimeout(resolve, ms));

async function readJson(response: Response): Promise<ApiData> {
  const data = await response.json().catch(() => ({})) as ApiData;
  if (!response.ok) {
    throw new Error(typeof data.error === "string" ? data.error : "The production service returned an error.");
  }
  return data;
}

export default function AutoProduction({ projectId, scenes }: Props) {
  const [status, setStatus] = useState("Review the estimate, then start batch production.");
  const [current, setCurrent] = useState(0);
  const [error, setError] = useState("");
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const started = useRef(false);

  const estimatedUsd = scenes.reduce((sum, scene) => {
    const seconds = Math.max(3, Math.min(45, Math.round(scene.duration_seconds || 5)));
    return sum + seconds * 0.066;
  }, 0);

  async function getVideoState(sceneId: string) {
    return readJson(await fetch(
      `/api/projects/${projectId}/scenes/${sceneId}/video`,
      { cache: "no-store" }
    ));
  }

  async function ensureVideo(scene: Scene) {
    let state = await getVideoState(scene.id);
    if (state.videoUrl || state.status === "completed") return;

    let jobId = typeof state.jobId === "string" ? state.jobId : "";
    const activeStatuses = ["submitting", "queued", "generating"];

    if (!jobId || !activeStatuses.includes(String(state.status))) {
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
        jobId = typeof submitted.jobId === "string" ? submitted.jobId : "";
        if (!jobId) throw new Error("The video provider did not return a job ID.");
      } catch (reason) {
        // Another tab may have submitted the same scene. Reuse its saved job.
        state = await getVideoState(scene.id);
        if (state.videoUrl || state.status === "completed") return;
        jobId = typeof state.jobId === "string" ? state.jobId : "";
        if (!jobId || !activeStatuses.includes(String(state.status))) throw reason;
      }
    }

    if (!jobId) throw new Error("Could not find the saved video job for scene " + scene.scene_number + ".");

    let missingJobRetries = 0;
    for (let attempt = 0; attempt < 90; attempt += 1) {
      setStatus("Generating video for scene " + scene.scene_number + "…");
      await wait(5000);

      const response = await fetch(
        `/api/projects/${projectId}/scenes/${scene.id}/video?jobId=${encodeURIComponent(jobId)}`,
        { cache: "no-store" }
      );

      // The provider submission and database update can finish a little later
      // than the first status check. Retry this short race instead of stopping.
      if (response.status === 404 && missingJobRetries < 6) {
        missingJobRetries += 1;
        continue;
      }

      const poll = await readJson(response);
      if (poll.status === "failed") {
        throw new Error(typeof poll.error === "string" ? poll.error : "Video generation failed for scene " + scene.scene_number + ".");
      }
      if (poll.status === "completed" || poll.videoUrl) return;
    }

    throw new Error("Scene " + scene.scene_number + " is still processing. Your provider job is saved; choose Resume batch production to continue later.");
  }

  async function ensureSpeech(scene: Scene) {
    const speechState = await readJson(await fetch(
      `/api/projects/${projectId}/scenes/${scene.id}/speech`,
      { cache: "no-store" }
    ));
    if (speechState.audioUrl) return;

    setStatus("Generating narration for scene " + scene.scene_number + "…");
    await readJson(await fetch(
      `/api/projects/${projectId}/scenes/${scene.id}/speech`,
      { method: "POST" }
    ));
  }

  async function runProduction() {
    if (started.current || busy || !scenes.length) return;

    const confirmed = window.confirm(
      "Batch production will generate every scene at 480p.\n\n" +
      "Estimated video-model cost: $" + estimatedUsd.toFixed(2) + " USD, using the current $0.066/second estimate. " +
      "Voice generation may have separate charges, and actual provider pricing can vary.\n\nContinue?"
    );
    if (!confirmed) return;

    started.current = true;
    setBusy(true);
    setError("");

    try {
      for (let index = 0; index < scenes.length; index += 1) {
        const scene = scenes[index];
        setCurrent(index + 1);
        await ensureVideo(scene);
        await ensureSpeech(scene);
      }

      setStatus("All scene videos and narration are ready for review.");
      setReady(true);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Automatic generation failed.");
      setStatus("Production paused. Completed clips and saved jobs can be reused when you resume.");
      started.current = false;
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel">
      <h2>Automatic production</h2>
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

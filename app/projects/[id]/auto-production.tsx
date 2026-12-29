"use client";

import { useEffect, useRef, useState } from "react";
import AssembleButton from "./assemble-button";

type Scene = { id: string; scene_number: number };
type Props = { projectId: string; scenes: Scene[] };

function readSession(key: string): string | null {
  try { return window.sessionStorage.getItem(key); } catch { return null; }
}
function writeSession(key: string, value: string) {
  try { window.sessionStorage.setItem(key, value); } catch { /* optional browser storage */ }
}

export default function AutoProduction({ projectId, scenes }: Props) {
  const [status, setStatus] = useState("Preparing scene generation…");
  const [current, setCurrent] = useState(0);
  const [error, setError] = useState("");
  const [ready, setReady] = useState(false);
  const started = useRef(false);

  useEffect(() => {
    const key = "open-video-studio:auto-production:" + projectId;
    if (started.current || !scenes.length) return;
    if (readSession(key) === "complete") {
      setCurrent(scenes.length);
      setStatus("All video clips and audio files are ready for review.");
      setReady(true);
      return;
    }
    if (readSession(key) === "started") {
      setStatus("Production was already started in this browser. Refresh to check the scene timeline.");
      return;
    }
    started.current = true;
    writeSession(key, "started");

    async function readJson(response: Response) {
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(typeof data.error === "string" ? data.error : "The production service returned an error.");
      return data;
    }

    async function run() {
      for (let index = 0; index < scenes.length; index += 1) {
        const scene = scenes[index];
        setCurrent(index + 1);
        setStatus("Submitting video for scene " + scene.scene_number + "…");
        const video = await readJson(await fetch(`/api/projects/${projectId}/scenes/${scene.id}/video`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ resolution: "480p" })
        }));

        let finished = false;
        let attempts = 0;
        while (!finished && attempts < 90) {
          attempts += 1;
          await new Promise(resolve => window.setTimeout(resolve, 5000));
          const poll = await readJson(await fetch(
            `/api/projects/${projectId}/scenes/${scene.id}/video?jobId=${encodeURIComponent(video.jobId)}`,
            { cache: "no-store" }
          ));
          if (poll.status === "failed") throw new Error(poll.error || "Video generation failed for scene " + scene.scene_number + ".");
          finished = poll.status === "completed";
          if (!finished) setStatus("Generating video for scene " + scene.scene_number + "…");
        }
        if (!finished) throw new Error("Video generation is taking longer than expected. Your job is saved; check the scene status and retry later.");

        setStatus("Generating Tamil narration for scene " + scene.scene_number + "…");
        await readJson(await fetch(`/api/projects/${projectId}/scenes/${scene.id}/speech`, { method: "POST" }));
      }
      writeSession(key, "complete");
      setStatus("All video clips and audio files are ready for review.");
      setReady(true);
      window.setTimeout(() => window.location.reload(), 800);
    }

    run().catch((reason: unknown) => {
      setError(reason instanceof Error ? reason.message : "Automatic generation failed.");
      setStatus("Generation stopped");
      // Allow an explicit retry after the user fixes the provider or network.
      writeSession(key, "failed");
    });
  }, [projectId, scenes]);

  if (error) return <section className="panel"><h2>Automatic generation stopped</h2><p className="error" role="alert">{error}</p><p className="muted">Your project and completed scene jobs are saved. Fix the provider connection or retry the affected scene below.</p></section>;
  return <section className="panel"><h2>Automatic production</h2><p className="muted">{status}</p><p className="tag">Scene {Math.min(current, scenes.length)} of {scenes.length}</p>{ready && current >= scenes.length && <><p className="notice">Review the generated clips and Tamil audio. Final assembly will happen only after confirmation.</p><AssembleButton projectId={projectId} /></>}</section>;
}

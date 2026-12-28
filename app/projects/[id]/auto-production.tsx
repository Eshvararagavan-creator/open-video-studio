"use client";

import { useEffect, useRef, useState } from "react";
import AssembleButton from "./assemble-button";

type Scene = { id: string; scene_number: number };
type Props = { projectId: string; scenes: Scene[] };

export default function AutoProduction({ projectId, scenes }: Props) {
  const [status, setStatus] = useState("Preparing scene generation…");
  const [current, setCurrent] = useState(0);
  const [error, setError] = useState("");
  const [ready, setReady] = useState(false);
  const started = useRef(false);

  useEffect(() => {
    const key = "open-video-studio:auto-production:" + projectId;
    if (started.current || !scenes.length) return;
    if (sessionStorage.getItem(key) === "complete") {
      window.setTimeout(() => {
        setCurrent(scenes.length);
        setStatus("All video clips and audio files are ready for review.");
        setReady(true);
      }, 0);
      return;
    }
    if (sessionStorage.getItem(key) === "started") return;
    started.current = true;
    sessionStorage.setItem(key, "started");

    async function run() {
      for (let index = 0; index < scenes.length; index += 1) {
        const scene = scenes[index];
        setCurrent(index + 1);
        setStatus("Generating video for scene " + scene.scene_number + "…");
        const videoResponse = await fetch(`/api/projects/${projectId}/scenes/${scene.id}/video`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ resolution: "480p" })
        });
        const video = await videoResponse.json();
        if (!videoResponse.ok) throw new Error(video.error || "Video generation could not be started.");

        let finished = false;
        while (!finished) {
          await new Promise((resolve) => setTimeout(resolve, 5000));
          const pollResponse = await fetch(`/api/projects/${projectId}/scenes/${scene.id}/video?jobId=${encodeURIComponent(video.jobId)}`, { cache: "no-store" });
          const poll = await pollResponse.json();
          if (!pollResponse.ok) throw new Error(poll.error || "Could not check video generation status.");
          if (poll.status === "failed") throw new Error(poll.error || "Video generation failed.");
          finished = poll.status === "completed";
          if (!finished) setStatus("Generating video for scene " + scene.scene_number + "…");
        }

        setStatus("Generating Tamil audio for scene " + scene.scene_number + "…");
        const speechResponse = await fetch(`/api/projects/${projectId}/scenes/${scene.id}/speech`, { method: "POST" });
        const speech = await speechResponse.json();
        if (!speechResponse.ok) throw new Error(speech.error || "Tamil audio generation failed.");
      }
      sessionStorage.setItem(key, "complete");
      setStatus("All video clips and audio files are ready for review.");
      setReady(true);
      window.setTimeout(() => window.location.reload(), 800);
    }

    run().catch((reason: unknown) => {
      setError(reason instanceof Error ? reason.message : "Automatic generation failed.");
      setStatus("Generation stopped");
    });
  }, [projectId, scenes]);

  if (error) return <section className="panel"><h2>Automatic generation stopped</h2><p className="error">{error}</p><p className="muted">Fix the provider configuration or retry the affected scene below.</p></section>;
  return <section className="panel"><h2>Automatic production</h2><p className="muted">{status}</p><p className="tag">Scene {Math.min(current, scenes.length)} of {scenes.length}</p>{ready && current >= scenes.length && <><p className="notice">Review the generated clips and Tamil audio. Final assembly will happen only after confirmation.</p><AssembleButton projectId={projectId} /></>}</section>;
}

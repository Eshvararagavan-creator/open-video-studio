import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const maxDuration = 300;

type Scene = { id: string; scene_number: number; video_path: string | null; audio_path: string | null };

function runFfmpeg(args: string[], cwd: string) {
  return new Promise<void>((resolve, reject) => {
    const child = spawn("ffmpeg", ["-hide_banner", "-loglevel", "error", ...args], { cwd });
    let stderr = "";
    child.stderr.on("data", (chunk) => { stderr += String(chunk); });
    child.on("error", (error) => reject(error));
    child.on("close", (code) => code === 0 ? resolve() : reject(new Error(stderr.slice(-1200) || `FFmpeg exited with code ${code}`)));
  });
}

async function download(url: string, path: string) {
  const response = await fetch(url, { signal: AbortSignal.timeout(180000) });
  if (!response.ok) throw new Error(`Could not download media (${response.status}).`);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (bytes.byteLength > 200 * 1024 * 1024) throw new Error("A scene asset exceeds the 200 MB assembly limit.");
  await writeFile(path, bytes);
}

export async function POST(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in required." }, { status: 401 });

  const { data: project } = await supabase.from("projects").select("id,aspect_ratio").eq("id", id).eq("owner_id", user.id).maybeSingle();
  if (!project) return NextResponse.json({ error: "Project not found." }, { status: 404 });
  const { data: scenes } = await supabase.from("project_scenes").select("id,scene_number,video_path,audio_path").eq("project_id", id).order("scene_number");
  const ordered = (scenes || []) as Scene[];
  if (!ordered.length) return NextResponse.json({ error: "No scenes are available for assembly." }, { status: 400 });
  if (ordered.some((scene) => !scene.video_path || !scene.audio_path)) return NextResponse.json({ error: "Generate and review every scene video and Tamil audio file before assembling." }, { status: 409 });

  const workdir = await mkdtemp(join(tmpdir(), "open-video-studio-"));
  try {
    const concatLines: string[] = [];
    for (const scene of ordered) {
      const videoSigned = await supabase.storage.from("studio-media").createSignedUrl(scene.video_path!, 600);
      const audioSigned = await supabase.storage.from("studio-media").createSignedUrl(scene.audio_path!, 600);
      if (!videoSigned.data?.signedUrl || !audioSigned.data?.signedUrl) throw new Error("Could not create a temporary media URL.");
      const videoInput = join(workdir, `${scene.scene_number}-video.mp4`);
      const audioInput = join(workdir, `${scene.scene_number}-audio.mp3`);
      const sceneOutput = join(workdir, `${scene.scene_number}-combined.mp4`);
      await download(videoSigned.data.signedUrl, videoInput);
      await download(audioSigned.data.signedUrl, audioInput);
      await runFfmpeg(["-y", "-i", videoInput, "-i", audioInput, "-map", "0:v:0", "-map", "1:a:0", "-c:v", "libx264", "-preset", "veryfast", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", sceneOutput], workdir);
      concatLines.push(`file '${sceneOutput.replaceAll("'", "'\\''")}'`);
    }

    const concatFile = join(workdir, "concat.txt");
    const finalFile = join(workdir, "final.mp4");
    await writeFile(concatFile, concatLines.join("\n") + "\n");
    await runFfmpeg(["-y", "-f", "concat", "-safe", "0", "-i", concatFile, "-c", "copy", finalFile], workdir);
    const finalBytes = await readFile(finalFile);
    if (finalBytes.byteLength > 500 * 1024 * 1024) return NextResponse.json({ error: "The final video exceeds the 500 MB storage limit." }, { status: 413 });

    const finalPath = `${user.id}/${id}/final-${randomUUID()}.mp4`;
    const { error: uploadError } = await supabase.storage.from("studio-media").upload(finalPath, finalBytes, { contentType: "video/mp4", upsert: false });
    if (uploadError) return NextResponse.json({ error: "Could not save the final video: " + uploadError.message }, { status: 500 });
    await supabase.from("projects").update({ status: "completed", updated_at: new Date().toISOString() }).eq("id", id).eq("owner_id", user.id);
    const signed = await supabase.storage.from("studio-media").createSignedUrl(finalPath, 3600);
    if (!signed.data?.signedUrl) return NextResponse.json({ error: "Video saved, but a playback URL could not be created." }, { status: 500 });
    return NextResponse.json({ status: "completed", videoUrl: signed.data.signedUrl, aspectRatio: project.aspect_ratio });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Final assembly failed." }, { status: 500 });
  } finally {
    await rm(workdir, { recursive: true, force: true });
  }
}

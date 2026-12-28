"use server";

import { randomUUID } from "node:crypto";
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import { tmpdir } from "node:os";
import { extname, join } from "node:path";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

function runFfmpeg(args: string[], cwd: string) {
  return new Promise<void>((resolve, reject) => {
    const child = spawn("ffmpeg", ["-hide_banner", "-loglevel", "error", ...args], { cwd });
    let stderr = "";
    child.stderr.on("data", (chunk) => { stderr += String(chunk); });
    child.on("error", (error) => reject(error));
    child.on("close", (code) => code === 0 ? resolve() : reject(new Error(stderr.slice(-600) || `FFmpeg exited with code ${code}`)));
  });
}

const supportedReferenceExtensions = new Set([".mp4", ".webm", ".mov", ".mkv", ".avi", ".mpeg", ".mpg", ".3gp"]);

async function saveReferenceVideo(supabase: Awaited<ReturnType<typeof createClient>>, userId: string, projectId: string, file: File) {
  if (file.size > 200 * 1024 * 1024) throw new Error("Reference video must be smaller than 200 MB.");
  const extension = extname(file.name).toLowerCase() || ".mp4";
  if (!file.type.startsWith("video/") && !supportedReferenceExtensions.has(extension)) throw new Error("Upload a supported video file such as MP4, MOV, WebM, MKV, or AVI.");
  const workdir = await mkdtemp(join(tmpdir(), "open-video-reference-"));
  const inputPath = join(workdir, "reference" + extension);
  try {
    await writeFile(inputPath, Buffer.from(await file.arrayBuffer()));
    const referencePath = `${userId}/${projectId}/reference-${randomUUID()}${extension}`;
    const { error: uploadError } = await supabase.storage.from("studio-media").upload(referencePath, await readFile(inputPath), { contentType: file.type || "video/mp4", upsert: false });
    if (uploadError) throw new Error("Could not save the reference video: " + uploadError.message);

    const framesDir = join(workdir, "frames");
    await import("node:fs/promises").then(({ mkdir }) => mkdir(framesDir));
    let framePaths: string[] = [];
    try {
      await runFfmpeg(["-y", "-i", inputPath, "-vf", "fps=1/5,scale=1280:-2", "-frames:v", "4", join(framesDir, "frame-%02d.jpg")], workdir);
      const frameFiles = (await readdir(framesDir)).filter((name) => name.endsWith(".jpg")).sort();
      for (const frameFile of frameFiles) {
        const path = `${userId}/${projectId}/reference-${randomUUID()}.jpg`;
        const { error } = await supabase.storage.from("studio-media").upload(path, await readFile(join(framesDir, frameFile)), { contentType: "image/jpeg", upsert: false });
        if (!error) framePaths.push(path);
      }
    } catch {
      // Keep the original upload; the project can still be reviewed or retried.
    }
    return { referencePath, framePaths };
  } finally {
    await rm(workdir, { recursive: true, force: true });
  }
}

export async function createProject(formData: FormData) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const title = String(formData.get("title") || "Untitled video").trim().slice(0, 120);
  const idea = String(formData.get("prompt") || "").trim().slice(0, 12000);
  const extraScript = String(formData.get("script") || "").trim().slice(0, 12000);
  const prompt = extraScript ? idea + "\n\nAdditional script and narration guidance:\n" + extraScript : idea;
  const language_code = String(formData.get("language_code") || "ta-IN");
  const aspect_ratio = String(formData.get("aspect_ratio") || "16:9");
  const voice_provider = ["sarvam", "elevenlabs"].includes(String(formData.get("voice_provider"))) ? String(formData.get("voice_provider")) : "sarvam";
  const durationMinutes = Number(formData.get("duration") || 5);
  const target_duration_seconds = Math.max(60, Math.min(21600, Math.round((Number.isFinite(durationMinutes) ? durationMinutes : 5) * 60)));
  const reference_prompt = String(formData.get("referencePrompt") || "").trim().slice(0, 6000) || null;
  const { data, error } = await supabase.from("projects").insert({ owner_id: user.id, title, prompt, language_code, aspect_ratio, voice_provider, target_duration_seconds, reference_prompt }).select("id").single();
  if (error || !data) redirect("/dashboard?error=" + encodeURIComponent(error?.message || "Could not create project"));

  const referenceFile = formData.get("referenceVideo");
  if (referenceFile instanceof File && referenceFile.size > 0) {
    try {
      const saved = await saveReferenceVideo(supabase, user.id, data.id, referenceFile);
      await supabase.from("projects").update({ reference_video_path: saved.referencePath, reference_frame_paths: saved.framePaths, updated_at: new Date().toISOString() }).eq("id", data.id).eq("owner_id", user.id);
    } catch (referenceError) {
      await supabase.from("projects").delete().eq("id", data.id).eq("owner_id", user.id);
      redirect("/dashboard?error=" + encodeURIComponent(referenceError instanceof Error ? referenceError.message : "Could not process reference video"));
    }
  }
  redirect("/projects/" + data.id + "?auto=1");
}

export async function signOut() { const supabase = await createClient(); await supabase.auth.signOut({ scope: "local" }); redirect("/"); }

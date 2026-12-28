import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { createClient } from "@/lib/supabase/server";

const TEXT_MODEL = "kling/v4.5-preview/text-to-video";
const REFERENCE_MODEL = "kling/v4.5-preview/reference-to-video";
const TEXT_QUEUE = "kling/v4.5-preview";

export async function POST(request: Request, context: { params: Promise<{ id: string; sceneId: string }> }) {
  const { id, sceneId } = await context.params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  const apiKey = process.env.FAL_KEY;
  if (!apiKey) return NextResponse.json({ error: "Video provider is not configured by the admin." }, { status: 503 });

  const { data: project } = await supabase.from("projects").select("id,aspect_ratio,reference_frame_paths,reference_prompt").eq("id", id).eq("owner_id", user.id).maybeSingle();
  if (!project) return NextResponse.json({ error: "Project not found." }, { status: 404 });
  const { data: scene } = await supabase.from("project_scenes").select("id,visual_prompt,duration_seconds").eq("id", sceneId).eq("project_id", id).maybeSingle();
  if (!scene?.visual_prompt?.trim()) return NextResponse.json({ error: "Generate a visual prompt for this scene first." }, { status: 400 });

  let body: { resolution?: string } = {};
  try { body = await request.json(); } catch { /* Use draft resolution. */ }
  const resolution = body.resolution === "1080p" ? "1080p" : "480p";
  const duration = Math.max(3, Math.min(45, Math.round(Number(scene.duration_seconds) || 5)));
  const estimatedUsd = duration * (resolution === "480p" ? 0.066 : 0.246);
  const referenceFramePaths = Array.isArray(project.reference_frame_paths) ? project.reference_frame_paths.filter((path): path is string => typeof path === "string").slice(0, 9) : [];
  let model = TEXT_MODEL;
  const imageUrls: string[] = [];
  for (const path of referenceFramePaths) {
    const { data: signed } = await supabase.storage.from("studio-media").createSignedUrl(path, 600);
    if (signed?.signedUrl) imageUrls.push(signed.signedUrl);
  }
  if (imageUrls.length) model = REFERENCE_MODEL;
  const prompt = [scene.visual_prompt.slice(0, 50000), project.reference_prompt ? "Reference direction: " + project.reference_prompt : "", imageUrls.length ? "Use the reference images as visual guidance: " + imageUrls.map((_, index) => "@Image" + (index + 1)).join(", ") + ". Create a new scene, not a copy of the reference." : ""].filter(Boolean).join("\n\n");

  const { data: activeJob } = await supabase.from("video_jobs").select("id").eq("scene_id", sceneId).eq("owner_id", user.id).in("stage", ["submitting", "queued", "generating"]).limit(1).maybeSingle();
  if (activeJob) return NextResponse.json({ error: "A video job is already active for this scene. Check its status before starting another." }, { status: 409 });
  const { data: job, error: insertError } = await supabase.from("video_jobs").insert({ project_id: id, scene_id: sceneId, owner_id: user.id, provider: "fal:" + model, stage: "submitting", progress: 0 }).select("id").single();
  if (insertError || !job) return NextResponse.json({ error: "Could not create a video job: " + (insertError?.message || "unknown error") }, { status: 500 });

  const input: Record<string, unknown> = { prompt, duration, resolution, aspect_ratio: project.aspect_ratio, enable_safety_checker: true };
  if (imageUrls.length) input.image_urls = imageUrls;
  const submitted = await fetch("https://queue.fal.run/" + model, { method: "POST", headers: { "Authorization": "Key " + apiKey, "Content-Type": "application/json" }, body: JSON.stringify(input), signal: AbortSignal.timeout(45000) });
  if (!submitted.ok) {
    const message = (await submitted.text()).slice(0, 350);
    await supabase.from("video_jobs").update({ stage: "failed", error_code: "FAL_" + submitted.status, updated_at: new Date().toISOString() }).eq("id", job.id).eq("owner_id", user.id);
    return NextResponse.json({ error: "Video provider rejected the request: " + message }, { status: 502 });
  }
  const queue = await submitted.json() as { request_id?: string };
  if (!queue.request_id) {
    await supabase.from("video_jobs").update({ stage: "failed", error_code: "MISSING_REQUEST_ID" }).eq("id", job.id).eq("owner_id", user.id);
    return NextResponse.json({ error: "Video provider returned no job ID." }, { status: 502 });
  }
  const { error: updateError } = await supabase.from("video_jobs").update({ provider_job_id: queue.request_id, stage: "queued", progress: 1, updated_at: new Date().toISOString() }).eq("id", job.id).eq("owner_id", user.id);
  if (updateError) return NextResponse.json({ error: "Provider job submitted, but the job record could not be updated." }, { status: 500 });
  await supabase.from("projects").update({ status: "generating", updated_at: new Date().toISOString() }).eq("id", id).eq("owner_id", user.id);
  return NextResponse.json({ jobId: job.id, status: "queued", duration, resolution, estimatedUsd, referenceMode: imageUrls.length > 0 });
}

export async function GET(request: Request, context: { params: Promise<{ id: string; sceneId: string }> }) {
  const { id, sceneId } = await context.params;
  const jobId = new URL(request.url).searchParams.get("jobId");
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  const { data: project } = await supabase.from("projects").select("id").eq("id", id).eq("owner_id", user.id).maybeSingle();
  if (!project) return NextResponse.json({ error: "Project not found." }, { status: 404 });
  if (!jobId) {
    const { data: scene } = await supabase.from("project_scenes").select("video_path").eq("id", sceneId).eq("project_id", id).maybeSingle();
    if (scene?.video_path) {
      const { data: signed } = await supabase.storage.from("studio-media").createSignedUrl(scene.video_path, 3600);
      if (signed?.signedUrl) return NextResponse.json({ status: "completed", videoUrl: signed.signedUrl });
    }
    const { data: latest } = await supabase.from("video_jobs").select("id,stage").eq("project_id", id).eq("scene_id", sceneId).eq("owner_id", user.id).order("created_at", { ascending: false }).limit(1).maybeSingle();
    return NextResponse.json({ status: latest?.stage || "idle", jobId: latest?.id || null });
  }
  const { data: job } = await supabase.from("video_jobs").select("*").eq("id", jobId).eq("project_id", id).eq("scene_id", sceneId).eq("owner_id", user.id).maybeSingle();
  if (!job?.provider_job_id) return NextResponse.json({ error: "Video job not found." }, { status: 404 });
  if (job.stage === "completed" && job.error_code === null) {
    const { data: scene } = await supabase.from("project_scenes").select("video_path").eq("id", sceneId).eq("project_id", id).maybeSingle();
    if (scene?.video_path) {
      const { data: signed } = await supabase.storage.from("studio-media").createSignedUrl(scene.video_path, 3600);
      if (signed?.signedUrl) return NextResponse.json({ status: "completed", videoUrl: signed.signedUrl });
    }
  }
  const apiKey = process.env.FAL_KEY;
  if (!apiKey) return NextResponse.json({ error: "Video provider is not configured." }, { status: 503 });
  const model = typeof job.provider === "string" && job.provider.startsWith("fal:") ? job.provider.slice(4) : TEXT_MODEL;
  const queueEndpoint = model === TEXT_MODEL ? TEXT_QUEUE : model;
  const headers = { "Authorization": "Key " + apiKey };
  const statusResponse = await fetch("https://queue.fal.run/" + queueEndpoint + "/requests/" + encodeURIComponent(job.provider_job_id) + "/status", { headers, signal: AbortSignal.timeout(30000), cache: "no-store" });
  if (!statusResponse.ok) return NextResponse.json({ error: "Could not check provider status." }, { status: 502 });
  const status = await statusResponse.json() as { status: string; error?: string };
  if (status.status === "IN_QUEUE" || status.status === "IN_PROGRESS") {
    await supabase.from("video_jobs").update({ stage: status.status === "IN_QUEUE" ? "queued" : "generating", progress: status.status === "IN_QUEUE" ? 5 : 50, updated_at: new Date().toISOString() }).eq("id", job.id).eq("owner_id", user.id);
    return NextResponse.json({ status: status.status.toLowerCase() });
  }
  if (status.error || status.status !== "COMPLETED") {
    await supabase.from("video_jobs").update({ stage: "failed", error_code: String(status.error || status.status).slice(0, 250), updated_at: new Date().toISOString() }).eq("id", job.id).eq("owner_id", user.id);
    return NextResponse.json({ status: "failed", error: status.error || "Video generation failed." });
  }
  const resultResponse = await fetch("https://queue.fal.run/" + queueEndpoint + "/requests/" + encodeURIComponent(job.provider_job_id), { headers, signal: AbortSignal.timeout(30000), cache: "no-store" });
  if (!resultResponse.ok) return NextResponse.json({ error: "Video result is not available yet." }, { status: 502 });
  const result = await resultResponse.json() as { video?: { url?: string; content_type?: string } };
  const videoUrl = result.video?.url;
  if (!videoUrl) return NextResponse.json({ error: "Provider completed without a video file." }, { status: 502 });
  const parsedUrl = new URL(videoUrl);
  if (parsedUrl.protocol !== "https:" || !(parsedUrl.hostname === "fal.media" || parsedUrl.hostname.endsWith(".fal.media"))) return NextResponse.json({ error: "Provider returned an unexpected media host." }, { status: 502 });
  const mediaResponse = await fetch(videoUrl, { signal: AbortSignal.timeout(180000) });
  if (!mediaResponse.ok || !mediaResponse.headers.get("content-type")?.includes("video/")) return NextResponse.json({ error: "Could not download the generated video." }, { status: 502 });
  const size = Number(mediaResponse.headers.get("content-length") || 0);
  if (size > 150 * 1024 * 1024) return NextResponse.json({ error: "Generated clip exceeds the 150 MB storage limit for this request." }, { status: 413 });
  const bytes = Buffer.from(await mediaResponse.arrayBuffer());
  if (bytes.byteLength > 150 * 1024 * 1024) return NextResponse.json({ error: "Generated clip exceeds the 150 MB storage limit for this request." }, { status: 413 });
  const path = user.id + "/" + id + "/" + sceneId + "-" + randomUUID() + ".mp4";
  const { error: uploadError } = await supabase.storage.from("studio-media").upload(path, bytes, { contentType: "video/mp4", upsert: false });
  if (uploadError) return NextResponse.json({ error: "Could not save the generated video: " + uploadError.message }, { status: 500 });
  const { error: sceneError } = await supabase.from("project_scenes").update({ video_path: path }).eq("id", sceneId).eq("project_id", id);
  if (sceneError) return NextResponse.json({ error: "Video saved, but the scene could not be updated." }, { status: 500 });
  await supabase.from("video_jobs").update({ stage: "completed", progress: 100, updated_at: new Date().toISOString() }).eq("id", job.id).eq("owner_id", user.id);
  const { data: signed } = await supabase.storage.from("studio-media").createSignedUrl(path, 3600);
  if (!signed?.signedUrl) return NextResponse.json({ error: "Video saved, but playback URL could not be created." }, { status: 500 });
  return NextResponse.json({ status: "completed", videoUrl: signed.signedUrl });
}

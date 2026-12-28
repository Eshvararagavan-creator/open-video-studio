import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { createClient } from "@/lib/supabase/server";
import { getVoiceCredentials, synthesizeVoice, type VoiceProvider } from "@/lib/providers/voice";

function splitText(text: string, limit = 2300): string[] {
  const words = text.trim().split(/\s+/);
  const chunks: string[] = [];
  let current = "";
  for (const word of words) {
    if ((current + " " + word).trim().length > limit && current) {
      chunks.push(current);
      current = word;
    } else current = (current + " " + word).trim();
  }
  if (current) chunks.push(current);
  return chunks;
}

export async function GET(_request: Request, context: { params: Promise<{ id: string; sceneId: string }> }) {
  const { id, sceneId } = await context.params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  const { data: project } = await supabase.from("projects").select("id").eq("id", id).eq("owner_id", user.id).maybeSingle();
  if (!project) return NextResponse.json({ error: "Project not found." }, { status: 404 });
  const { data: scene } = await supabase.from("project_scenes").select("audio_path").eq("id", sceneId).eq("project_id", id).maybeSingle();
  if (!scene?.audio_path) return NextResponse.json({ audioUrl: null });
  const { data: signed } = await supabase.storage.from("studio-media").createSignedUrl(scene.audio_path, 3600);
  return NextResponse.json({ audioUrl: signed?.signedUrl || null });
}

export async function POST(_request: Request, context: { params: Promise<{ id: string; sceneId: string }> }) {
  const { id, sceneId } = await context.params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in required." }, { status: 401 });

  const { data: project } = await supabase.from("projects").select("id,language_code,voice_provider").eq("id", id).eq("owner_id", user.id).maybeSingle();
  if (!project) return NextResponse.json({ error: "Project not found." }, { status: 404 });
  const provider = (project.voice_provider || "sarvam") as VoiceProvider;
  const credentials = await getVoiceCredentials(supabase, user.id, provider);
  if (!credentials) return NextResponse.json({ error: `${provider === "elevenlabs" ? "ElevenLabs" : "Sarvam"} is not connected. Open AI providers and connect an account first.` }, { status: 503 });

  const { data: scene } = await supabase.from("project_scenes").select("id,narration_text").eq("id", sceneId).eq("project_id", id).maybeSingle();
  if (!scene?.narration_text?.trim()) return NextResponse.json({ error: "Add narration text to this scene first." }, { status: 400 });
  const chunks = splitText(scene.narration_text);
  if (chunks.length > 6) return NextResponse.json({ error: "This scene is too long for one voice job. Split it into shorter scenes." }, { status: 413 });

  try {
    const audioParts: Buffer[] = [];
    for (const text of chunks) audioParts.push(await synthesizeVoice(provider, credentials.apiKey, text, project.language_code || "ta-IN", credentials.voiceId));
    const path = user.id + "/" + id + "/" + sceneId + "-" + randomUUID() + ".mp3";
    const { error: uploadError } = await supabase.storage.from("studio-media").upload(path, Buffer.concat(audioParts), { contentType: "audio/mpeg", upsert: false });
    if (uploadError) return NextResponse.json({ error: "Could not save generated audio: " + uploadError.message }, { status: 500 });
    const { error: updateError } = await supabase.from("project_scenes").update({ audio_path: path }).eq("id", sceneId).eq("project_id", id);
    if (updateError) return NextResponse.json({ error: "Audio saved, but scene metadata could not be updated." }, { status: 500 });
    const { data: signed } = await supabase.storage.from("studio-media").createSignedUrl(path, 3600);
    if (!signed?.signedUrl) return NextResponse.json({ error: "Audio saved, but a playback URL could not be created." }, { status: 500 });
    return NextResponse.json({ audioUrl: signed.signedUrl, provider, expiresIn: 3600 });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Voice generation failed." }, { status: 502 });
  }
}

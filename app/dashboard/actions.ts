"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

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

  const { data, error } = await supabase.from("projects").insert({
    owner_id: user.id,
    title,
    prompt,
    language_code,
    aspect_ratio,
    voice_provider,
    target_duration_seconds
  }).select("id").single();
  if (error || !data) redirect("/dashboard?error=" + encodeURIComponent(error?.message || "Could not create project"));
  redirect("/projects/" + data.id + "?auto=1");
}
export async function signOut(){const supabase=await createClient();await supabase.auth.signOut({scope:"local"});redirect("/");}

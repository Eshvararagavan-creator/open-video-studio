"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { encryptProviderSecret, type VoiceProvider } from "@/lib/providers/voice";

export async function saveProvider(formData: FormData) {
  const provider = String(formData.get("provider") || "") as VoiceProvider;
  const apiKey = String(formData.get("apiKey") || "").trim();
  const voiceId = String(formData.get("voiceId") || "").trim().slice(0, 200);
  if (!["sarvam", "elevenlabs"].includes(provider) || !apiKey) redirect("/dashboard/providers?error=Choose%20a%20provider%20and%20enter%20an%20API%20key");
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  let encrypted: string;
  try { encrypted = encryptProviderSecret(apiKey); } catch { redirect("/dashboard/providers?error=Provider%20encryption%20is%20not%20configured%20by%20the%20administrator"); }
  const { error } = await supabase.from("provider_connections").upsert({ owner_id: user.id, provider, encrypted_api_key: encrypted, voice_id: voiceId || null, updated_at: new Date().toISOString() }, { onConflict: "owner_id,provider" });
  if (error) redirect("/dashboard/providers?error=" + encodeURIComponent(error.message));
  redirect("/dashboard/providers?message=Provider%20connected");
}

export async function removeProvider(formData: FormData) {
  const provider = String(formData.get("provider") || "") as VoiceProvider;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  await supabase.from("provider_connections").delete().eq("owner_id", user.id).eq("provider", provider);
  redirect("/dashboard/providers?message=Provider%20removed");
}

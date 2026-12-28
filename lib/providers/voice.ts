import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";

export type VoiceProvider = "sarvam" | "elevenlabs";

type Connection = { provider: VoiceProvider; encrypted_api_key: string; voice_id: string | null };

function encryptionKey() {
  const value = process.env.PROVIDER_ENCRYPTION_KEY || "";
  if (!/^[0-9a-fA-F]{64}$/.test(value)) throw new Error("PROVIDER_ENCRYPTION_KEY must be a 64-character hexadecimal key.");
  return Buffer.from(value, "hex");
}

export function encryptProviderSecret(secret: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(secret, "utf8"), cipher.final()]);
  return [iv.toString("hex"), cipher.getAuthTag().toString("hex"), encrypted.toString("hex")].join(":");
}

function decryptProviderSecret(value: string) {
  const [ivHex, tagHex, encryptedHex] = value.split(":");
  if (!ivHex || !tagHex || !encryptedHex) throw new Error("Stored provider credential is invalid.");
  const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), Buffer.from(ivHex, "hex"));
  decipher.setAuthTag(Buffer.from(tagHex, "hex"));
  return Buffer.concat([decipher.update(Buffer.from(encryptedHex, "hex")), decipher.final()]).toString("utf8");
}

export async function getVoiceCredentials(supabase: SupabaseClient, userId: string, provider: VoiceProvider) {
  const { data } = await supabase.from("provider_connections").select("provider,encrypted_api_key,voice_id").eq("owner_id", userId).eq("provider", provider).maybeSingle() as { data: Connection | null };
  if (data?.encrypted_api_key) return { apiKey: decryptProviderSecret(data.encrypted_api_key), voiceId: data.voice_id || undefined };
  if (provider === "sarvam" && process.env.SARVAM_API_KEY) return { apiKey: process.env.SARVAM_API_KEY, voiceId: process.env.SARVAM_TAMIL_SPEAKER || "ratan" };
  if (provider === "elevenlabs" && process.env.ELEVENLABS_API_KEY) return { apiKey: process.env.ELEVENLABS_API_KEY, voiceId: process.env.ELEVENLABS_VOICE_ID || undefined };
  return null;
}

export async function synthesizeVoice(provider: VoiceProvider, apiKey: string, text: string, languageCode: string, voiceId?: string) {
  if (provider === "sarvam") {
    const response = await fetch("https://api.sarvam.ai/text-to-speech", {
      method: "POST",
      headers: { "api-subscription-key": apiKey, "Content-Type": "application/json" },
      body: JSON.stringify({ text, language_code: languageCode || "ta-IN", model: process.env.SARVAM_TTS_MODEL || "bulbul:v3", speaker: voiceId || "ratan", output_audio_codec: "mp3", speech_sample_rate: 24000, enable_preprocessing: true }),
      signal: AbortSignal.timeout(90000)
    });
    if (!response.ok) throw new Error("Sarvam returned HTTP " + response.status + ".");
    const payload = await response.json() as { audios?: string[] };
    if (!payload.audios?.[0]) throw new Error("Sarvam returned no audio.");
    return Buffer.from(payload.audios[0], "base64");
  }

  if (!voiceId) throw new Error("ElevenLabs requires a voice ID in provider settings.");
  const response = await fetch("https://api.elevenlabs.io/v1/text-to-speech/" + encodeURIComponent(voiceId), {
    method: "POST",
    headers: { "xi-api-key": apiKey, "Content-Type": "application/json", Accept: "audio/mpeg" },
    body: JSON.stringify({ text, model_id: "eleven_multilingual_v2", output_format: "mp3_44100_128" }),
    signal: AbortSignal.timeout(90000)
  });
  if (!response.ok) throw new Error("ElevenLabs returned HTTP " + response.status + ".");
  return Buffer.from(await response.arrayBuffer());
}

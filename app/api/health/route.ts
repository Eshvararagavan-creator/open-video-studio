import { NextResponse } from "next/server";

export async function GET() {
  return NextResponse.json({
    status: "ok",
    service: "open-video-studio",
    capabilities: {
      supabaseConfigured: Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY),
      aiDirectorConfigured: Boolean(process.env.OPENAI_API_KEY),
      tamilVoiceConfigured: Boolean(process.env.SARVAM_API_KEY),
      videoProviderConfigured: Boolean(process.env.FAL_KEY),
      renderWorkerConfigured: Boolean(process.env.RENDER_WORKER_URL && process.env.RENDER_WORKER_TOKEN)
    },
    note: "Configuration presence only; provider connectivity is not tested by this endpoint."
  }, { headers: { "Cache-Control": "no-store" } });
}
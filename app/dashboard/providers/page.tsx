import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { removeProvider, saveProvider } from "./actions";
import { SubmitButton } from "@/app/components/submit-button";

export default async function ProvidersPage({ searchParams }: { searchParams: Promise<{ error?: string; message?: string }> }) {
  const query = await searchParams;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: connections } = await supabase.from("provider_connections").select("provider,voice_id,updated_at").eq("owner_id", user.id);
  const connected = new Map((connections || []).map((item) => [item.provider, item]));
  return <main className="shell"><nav className="nav"><Link className="brand" href="/dashboard"><span className="brandmark">OV</span> Open Video Studio</Link><Link href="/dashboard">← Projects</Link></nav><section className="form"><div className="eyebrow">AI PROVIDERS</div><h1>Connect your voice tools</h1><p className="muted">Your API keys are encrypted on the server and never shown again. You pay each provider directly for its usage.</p>{query.error && <p className="error" role="alert">{query.error}</p>}{query.message && <p className="notice" role="status">{query.message}</p>}<div className="panel"><h2>Connected providers</h2><p className="muted">Sarvam is the default fallback when the platform key is configured. ElevenLabs requires your own key and voice ID.</p>{(["sarvam", "elevenlabs"] as const).map((provider) => <div className="row" key={provider} style={{ padding: "12px 0", borderBottom: "1px solid var(--line)" }}><div><strong>{provider === "sarvam" ? "Sarvam AI" : "ElevenLabs"}</strong><p className="muted">{connected.has(provider) ? "Connected" : "Not connected"}{provider === "elevenlabs" && connected.get(provider)?.voice_id ? " · Voice ID saved" : ""}</p></div>{connected.has(provider) && <form action={removeProvider}><input type="hidden" name="provider" value={provider}/><SubmitButton className="btn" pendingText="Removing…">Remove</SubmitButton></form>}</div>)}</div><h2 className="section-title">Connect or replace a provider</h2><form action={saveProvider}><div className="field"><label>Provider</label><select name="provider" defaultValue="elevenlabs"><option value="sarvam">Sarvam AI</option><option value="elevenlabs">ElevenLabs</option></select></div><div className="field"><label>API key</label><input name="apiKey" type="password" required autoComplete="off" placeholder="Paste provider API key"/></div><div className="field"><label>Voice ID (required for ElevenLabs)</label><input name="voiceId" placeholder="ElevenLabs voice ID; leave blank for Sarvam" maxLength={200}/></div><SubmitButton pendingText="Saving securely…">Save provider securely</SubmitButton></form><p className="muted"><Link href="/dashboard">Return to dashboard</Link></p></section></main>;
}

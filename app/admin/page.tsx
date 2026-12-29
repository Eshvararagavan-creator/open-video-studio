import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { updateUserRole } from "./actions";
import { SubmitButton } from "@/app/components/submit-button";

export default async function AdminPage({ searchParams }: { searchParams: Promise<{ error?: string; message?: string }> }) {
  const notice = await searchParams;
  const supabase = await createClient();
  const { data: verified, error: claimsError } = await supabase.auth.getClaims();
  const claims = verified?.claims;
  const userId = typeof claims?.sub === "string" ? claims.sub : null;
  if (claimsError || !userId) redirect("/login");

  const { data: profile } = await supabase.from("profiles").select("role").eq("id", userId).maybeSingle();
  if (!profile || !["admin", "super_admin"].includes(profile.role)) redirect("/dashboard");

  const [{ count: users }, { count: projects }, { data: settings }, { data: members }] = await Promise.all([
    supabase.from("profiles").select("*", { count: "exact", head: true }),
    supabase.from("projects").select("*", { count: "exact", head: true }),
    supabase.from("platform_settings").select("key,value").order("key"),
    supabase.from("profiles").select("id,email,display_name,role,created_at").order("created_at", { ascending: false }).limit(100)
  ]);

  return <main className="shell">
    <nav className="nav"><Link className="brand" href="/dashboard"><span className="brandmark">OV</span> Open Video Studio</Link><Link href="/dashboard">Creator view</Link></nav>
    <header className="pagehead"><div><div className="eyebrow">PLATFORM CONTROL</div><h1>Admin console</h1><p className="muted">Manage studio configuration and monitor platform usage.</p></div><span className="tag">{profile.role}</span></header>
    {notice.error && <p className="error" role="alert">{notice.error}</p>}
    {notice.message && <p className="notice" role="status">{notice.message}</p>}
    <div className="grid"><div className="stat"><span>Registered users</span><strong>{users ?? "—"}</strong></div><div className="stat"><span>Video projects</span><strong>{projects ?? "—"}</strong></div><div className="stat"><span>Video provider</span><strong>{process.env.VIDEO_PROVIDER || "Not set"}</strong></div></div>
    <h2 className="section-title">Platform settings</h2>
    <div className="panel"><p className="muted">Values shown without exposing secrets. Add provider keys as server environment variables in your deployment dashboard.</p>{settings?.map(s => <div className="row" key={s.key} style={{ padding: "12px 0", borderBottom: "1px solid var(--line)" }}><strong>{s.key}</strong><span className="tag">{s.value}</span></div>)}</div>
    <h2 className="section-title">User management</h2>
    <div className="panel">{members?.length ? members.map(member => <div className="row" key={member.id} style={{ padding: "12px 0", borderBottom: "1px solid var(--line)" }}><div><strong>{member.display_name || "Creator"}</strong><p className="muted">{member.email}</p></div><div className="row"><span className="tag">{member.role}</span>{profile.role === "super_admin" && member.role !== "super_admin" ? <form action={updateUserRole} className="row"><input type="hidden" name="userId" value={member.id} /><select name="role" defaultValue={member.role} aria-label="User role"><option value="user">User</option><option value="admin">Admin</option></select><SubmitButton className="btn" pendingText="Saving…">Save</SubmitButton></form> : null}</div></div>) : <p className="muted">No registered users yet.</p>}</div>
    <h2 className="section-title">Provider connections</h2>
    <div className="grid"><div className="feature"><h3>Sarvam AI · Tamil voice</h3><p className="muted">{process.env.SARVAM_API_KEY ? "Server key configured · " + (process.env.SARVAM_TTS_MODEL || "bulbul:v3") + " / " + (process.env.SARVAM_TAMIL_SPEAKER || "ratan") : "API key not configured"}</p></div><div className="feature"><h3>Video provider</h3><p className="muted">{process.env.FAL_KEY ? "Fal key configured" : "Provider key not configured"}</p></div><div className="feature"><h3>AI Director</h3><p className="muted">{process.env.OPENAI_API_KEY ? "OpenAI key configured" : "Rule-based planning active"}</p></div></div>
    <p className="muted">Admin authorization is database-role based. Keep all provider secrets server-side.</p>
  </main>;
}

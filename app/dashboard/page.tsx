import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { signOut } from "./actions";
import { SubmitButton } from "@/app/components/submit-button";

export default async function Dashboard({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const supabase = await createClient();
  const { data: verified, error: claimsError } = await supabase.auth.getClaims();
  const claims = verified?.claims;
  const userId = typeof claims?.sub === "string" ? claims.sub : null;
  if (claimsError || !userId) redirect("/login");

  const [{ data: profile }, { data: projects }] = await Promise.all([
    supabase.from("profiles").select("display_name,role").eq("id", userId).maybeSingle(),
    supabase.from("projects").select("id,title,status,target_duration_seconds,language_code,updated_at").eq("owner_id", userId).order("updated_at", { ascending: false }).limit(30)
  ]);
  const email = typeof claims?.email === "string" ? claims.email : "Creator";

  return <main className="shell">
    <nav className="nav"><Link className="brand" href="/"><span className="brandmark">OV</span> Open Video Studio</Link><div className="navlinks"><span>{profile?.display_name || email}</span><Link href="/dashboard/providers">AI providers</Link>{profile?.role === "admin" || profile?.role === "super_admin" ? <Link href="/admin">Admin</Link> : null}<form action={signOut}><SubmitButton className="btn" pendingText="Signing out…">Sign out</SubmitButton></form></div></nav>
    <header className="pagehead"><div><div className="eyebrow">CREATOR WORKSPACE</div><h1>Your projects</h1><p className="muted">Plan a story, build scenes and prepare your next video.</p></div><Link className="btn primary" href="/dashboard/new">＋ New video</Link></header>
    {error && <p className="error" role="alert">{error}</p>}
    <div className="grid"><div className="stat"><span>Projects</span><strong>{projects?.length || 0}</strong></div><div className="stat"><span>Workspace</span><strong>Ready</strong></div><div className="stat"><span>Default narration</span><strong>தமிழ்</strong></div></div>
    <h2 className="section-title">Recent projects</h2>
    {projects?.length ? <div className="grid">{projects.map(p => <Link className="project" key={p.id} href={"/projects/" + p.id}><div className="row"><span className="tag">{p.status}</span><small>{p.language_code}</small></div><div><h3>{p.title}</h3><small>{Math.round(p.target_duration_seconds / 60)} min · Updated {new Date(p.updated_at).toLocaleDateString()}</small></div></Link>)}</div> : <div className="empty"><h3>Your first video starts here</h3><p>Create a project and let the AI Director break your idea into scenes.</p><Link className="btn primary" href="/dashboard/new">Create first project</Link></div>}
    <footer className="footer">Your projects are private to your account. Provider credentials are encrypted and scoped to your account.</footer>
  </main>;
}

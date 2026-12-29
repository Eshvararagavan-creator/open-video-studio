import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { generatePlan } from "./plan";
import AutoPlanStarter from "./auto-plan-starter";
import AutoProduction from "./auto-production";
import SpeechButton from "./speech-button";
import VideoButton from "./video-button";
import { SubmitButton } from "@/app/components/submit-button";

export default async function ProjectPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ message?: string; error?: string; auto?: string }> }) {
  const { id } = await params;
  const q = await searchParams;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: project } = await supabase.from("projects").select("*").eq("id", id).eq("owner_id", user.id).maybeSingle();
  if (!project) notFound();
  const { data: scenes } = await supabase.from("project_scenes").select("*").eq("project_id", id).order("scene_number");
  const auto = q.auto === "1";
  const sceneList = (scenes || []).map((scene) => ({
    id: scene.id,
    scene_number: scene.scene_number,
    duration_seconds: scene.duration_seconds
  }));

  return <main className="shell">
    <nav className="nav"><Link className="brand" href="/dashboard"><span className="brandmark">OV</span> Open Video Studio</Link><Link href="/dashboard">← All projects</Link></nav>
    <header className="pagehead"><div><div className="eyebrow">PRODUCTION WORKSPACE</div><h1>{project.title}</h1><p className="muted">{project.language_code} · {project.aspect_ratio} · {Math.round(project.target_duration_seconds / 60)} min</p></div><span className="tag">{project.status}</span></header>
    {q.message && <p className="notice">{q.message}</p>}
    {q.error && <p className="error">{q.error}</p>}
    {auto && !scenes?.length && <AutoPlanStarter projectId={id} generatePlan={generatePlan} />}
    {auto && !!scenes?.length && <AutoProduction projectId={id} scenes={sceneList} />}
    <section className="panel"><div className="row"><div><h2>AI Director</h2><p className="muted">Create a structured script and scene plan from your idea.</p></div><form action={generatePlan}><input type="hidden" name="projectId" value={id}/><SubmitButton pendingText="Generating plan…">Generate production plan ✦</SubmitButton></form></div><p className="muted">{project.prompt}</p></section>
    <h2 className="section-title">Scene timeline ({scenes?.length || 0})</h2>
    {scenes?.length ? <div className="grid">{scenes.map(s => <article className="project" key={s.id}><div className="row"><span className="tag">Scene {s.scene_number}</span><small>{s.duration_seconds || 0}s</small></div><div><h3>{s.narration_text || "Narration pending"}</h3><p className="muted">{s.visual_prompt || "Visual prompt pending"}</p><SpeechButton projectId={id} sceneId={s.id}/><VideoButton projectId={id} sceneId={s.id} durationSeconds={s.duration_seconds}/></div></article>)}</div> : <div className="empty"><h3>Preparing your production</h3><p>The AI Director will create the scene breakdown automatically.</p></div>}
    <h2 className="section-title">Production stages</h2><div className="grid"><div className="feature"><span className="tag">Automatic</span><h3>Script & storyboard</h3><p className="muted">Created from your prompt and additional script.</p></div><div className="feature"><span className="tag">Automatic</span><h3>Video and Tamil audio</h3><p className="muted">Generated scene by scene for review.</p></div><div className="feature"><span className="tag">After confirmation</span><h3>Final assembly</h3><p className="muted">The approved files will be combined into one final video.</p></div></div>
  </main>;
}

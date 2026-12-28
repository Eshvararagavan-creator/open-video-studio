"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

type Scene = { narration_text: string; visual_prompt: string; duration_seconds: number };
type ScenePlan = { scenes: Scene[] };

function fallbackPlan(prompt: string, total: number): Scene[] {
  const chunks = prompt.split(/[.!?\n]+/).map(x => x.trim()).filter(Boolean);
  const count = Math.max(3, Math.min(120, Math.ceil(total / 30)));
  const beats = ["Opening hook", "Context and setup", "The central moment", "Rising tension", "Key reveal or explanation", "Resolution and closing"];
  return Array.from({ length: count }, (_, i) => {
    const seed = chunks[i % Math.max(chunks.length, 1)] || prompt;
    return {
      narration_text: (i === 0 ? "Opening: " : beats[i % beats.length] + ": ") + seed + ". Develop this beat clearly, naturally and with continuity.",
      visual_prompt: "Cinematic scene " + (i + 1) + ". Visualize: " + seed + ". Maintain consistent characters, location, lighting and visual style. Include shot composition and camera movement.",
      duration_seconds: Math.round(total / count)
    };
  });
}

async function createWithOpenAI(prompt: string, duration: number, language: string): Promise<ScenePlan> {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) throw new Error("OPENAI_API_KEY is not configured.");
  const schema = {
    type: "object",
    properties: {
      scenes: {
        type: "array",
        items: {
          type: "object",
          properties: {
            narration_text: { type: "string" },
            visual_prompt: { type: "string" },
            duration_seconds: { type: "number" }
          },
          required: ["narration_text", "visual_prompt", "duration_seconds"],
          additionalProperties: false
        }
      }
    },
    required: ["scenes"],
    additionalProperties: false
  };
  const response = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: { "Authorization": "Bearer " + apiKey, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: process.env.OPENAI_MODEL || "gpt-6.3-astra",
      instructions: "You are an expert video showrunner. Create a production-ready scene breakdown. Respect the requested language. Narration should sound natural when spoken aloud. Visual prompts should be concrete, cinematic, safe, and maintain continuity. Do not claim to diagnose real people or fabricate facts.",
      input: "Language: " + language + "\nTarget duration seconds: " + duration + "\nCreate 3 to 120 scenes with durations adding up to approximately the target. Use about 30 seconds per scene so each scene can be generated as a short video clip.\nVideo brief:\n" + prompt,
      text: { format: { type: "json_schema", name: "video_scene_plan", strict: true, schema } },
      max_output_tokens: 20000
    }),
    signal: AbortSignal.timeout(90000)
  });
  if (!response.ok) throw new Error("AI provider returned HTTP " + response.status + ".");
  const data = await response.json() as { output_text?: string };
  if (!data.output_text) throw new Error("AI provider returned no scene plan.");
  const parsed = JSON.parse(data.output_text) as ScenePlan;
  if (!Array.isArray(parsed.scenes) || parsed.scenes.length < 1 || parsed.scenes.length > 120) throw new Error("AI returned an invalid scene list.");
  return parsed;
}

export async function generatePlan(formData: FormData) {
  const id = String(formData.get("projectId") || "");
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: project } = await supabase.from("projects").select("id,prompt,target_duration_seconds,language_code").eq("id", id).eq("owner_id", user.id).single();
  if (!project) redirect("/dashboard");

  let scenes: Scene[];
  try {
    const plan = process.env.OPENAI_API_KEY
      ? await createWithOpenAI(project.prompt, project.target_duration_seconds, project.language_code)
      : { scenes: fallbackPlan(project.prompt, project.target_duration_seconds) };
    scenes = plan.scenes.map((scene, index) => ({
      narration_text: String(scene.narration_text).slice(0, 12000),
      visual_prompt: String(scene.visual_prompt).slice(0, 12000),
      duration_seconds: Math.max(1, Math.min(3600, Number(scene.duration_seconds) || 1)),
      scene_number: index + 1
    }));
  } catch (error) {
    const message = error instanceof Error ? error.message : "AI planning failed.";
    redirect("/projects/" + id + "?error=" + encodeURIComponent(message));
  }

  const { error: deleteError } = await supabase.from("project_scenes").delete().eq("project_id", id);
  if (deleteError) redirect("/projects/" + id + "?error=" + encodeURIComponent(deleteError.message));
  const { error } = await supabase.from("project_scenes").insert(scenes.map(scene => ({ ...scene, project_id: id, status: "planned" })));
  if (error) redirect("/projects/" + id + "?error=" + encodeURIComponent(error.message));
  await supabase.from("projects").update({ status: "planning", updated_at: new Date().toISOString() }).eq("id", id).eq("owner_id", user.id);
  redirect("/projects/" + id + "?message=Scene%20plan%20created&auto=1");
}

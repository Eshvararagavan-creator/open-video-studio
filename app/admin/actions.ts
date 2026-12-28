"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export async function updateUserRole(formData: FormData) {
  const targetId = String(formData.get("userId") || "");
  const nextRole = String(formData.get("role") || "");
  if (!targetId || !["user", "admin"].includes(nextRole)) redirect("/admin?error=Invalid%20role%20change");

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: actor } = await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle();
  if (actor?.role !== "super_admin") redirect("/admin?error=Only%20the%20super%20admin%20can%20change%20roles");
  if (targetId === user.id) redirect("/admin?error=You%20cannot%20change%20your%20own%20role");

  const { data: target } = await supabase.from("profiles").select("id,role").eq("id", targetId).maybeSingle();
  if (!target || target.role === "super_admin") redirect("/admin?error=That%20account%20cannot%20be%20changed");

  const { error } = await supabase.from("profiles").update({ role: nextRole, updated_at: new Date().toISOString() }).eq("id", targetId);
  if (error) redirect("/admin?error=" + encodeURIComponent(error.message));
  await supabase.from("admin_audit_logs").insert({
    actor_id: user.id,
    action: "user_role_changed",
    target_type: "profile",
    target_id: targetId,
    metadata: { previous_role: target.role, next_role: nextRole }
  });
  redirect("/admin?message=User%20role%20updated");
}
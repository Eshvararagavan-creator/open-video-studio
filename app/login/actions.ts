"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getAuthCallbackUrl } from "@/lib/site-url";

export async function login(formData: FormData) {
  const email = String(formData.get("email") || "").trim().toLowerCase();
  const password = String(formData.get("password") || "");
  if (!email || !password) redirect("/login?error=Enter%20your%20email%20and%20password");

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error || !data.user) redirect("/login?error=Invalid%20email%20or%20password");

  // signInWithPassword already returns the authenticated user. Reuse that
  // identity instead of making another auth.getUser() network round trip.
  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", data.user.id)
    .maybeSingle();

  redirect(profile?.role === "admin" || profile?.role === "super_admin" ? "/admin" : "/dashboard");
}

export async function sendOtp(formData: FormData) {
  const email = String(formData.get("email") || "").trim().toLowerCase();
  if (!email) redirect("/login?error=Enter%20your%20email%20to%20receive%20a%20verification%20code");

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: { shouldCreateUser: false, emailRedirectTo: getAuthCallbackUrl() }
  });
  if (error) redirect("/login?error=Could%20not%20send%20the%20verification%20code");
  redirect("/login?message=Check%20your%20email%20for%20the%20one-time%20code&otp=1&email=" + encodeURIComponent(email));
}

export async function verifyOtp(formData: FormData) {
  const email = String(formData.get("email") || "").trim().toLowerCase();
  const token = String(formData.get("token") || "").trim();
  if (!email || !/^\\d{6}$/.test(token)) {
    redirect("/login?error=Enter%20the%206-digit%20verification%20code&otp=1&email=" + encodeURIComponent(email));
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.verifyOtp({ email, token, type: "email" });
  if (error || !data.user) {
    redirect("/login?error=Invalid%20or%20expired%20verification%20code&otp=1&email=" + encodeURIComponent(email));
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", data.user.id)
    .maybeSingle();
  redirect(profile?.role === "admin" || profile?.role === "super_admin" ? "/admin" : "/dashboard");
}

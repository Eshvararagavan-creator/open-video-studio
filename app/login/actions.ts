"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

async function redirectForCurrentUser() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login?error=Your%20session%20could%20not%20be%20created");
  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle();
  redirect(profile?.role === "admin" || profile?.role === "super_admin" ? "/admin" : "/dashboard");
}

export async function login(formData: FormData) {
  const email = String(formData.get("email") || "").trim().toLowerCase();
  const password = String(formData.get("password") || "");
  if (!email || !password) redirect("/login?error=Enter%20your%20email%20and%20password");

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) redirect("/login?error=Invalid%20email%20or%20password");
  await redirectForCurrentUser();
}

export async function sendOtp(formData: FormData) {
  const email = String(formData.get("email") || "").trim().toLowerCase();
  if (!email) redirect("/login?error=Enter%20your%20email%20to%20receive%20a%20verification%20code");

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: {
      shouldCreateUser: false,
      emailRedirectTo: process.env.NEXT_PUBLIC_SITE_URL ? process.env.NEXT_PUBLIC_SITE_URL + "/auth/callback" : undefined
    }
  });
  if (error) redirect("/login?error=Could%20not%20send%20the%20verification%20code");
  redirect("/login?message=Check%20your%20email%20for%20the%20one-time%20code&otp=1&email=" + encodeURIComponent(email));
}

export async function verifyOtp(formData: FormData) {
  const email = String(formData.get("email") || "").trim().toLowerCase();
  const token = String(formData.get("token") || "").trim();
  if (!email || !/^\d{6}$/.test(token)) redirect("/login?error=Enter%20the%206-digit%20verification%20code&otp=1&email=" + encodeURIComponent(email));

  const supabase = await createClient();
  const { error } = await supabase.auth.verifyOtp({ email, token, type: "email" });
  if (error) redirect("/login?error=Invalid%20or%20expired%20verification%20code&otp=1&email=" + encodeURIComponent(email));
  await redirectForCurrentUser();
}

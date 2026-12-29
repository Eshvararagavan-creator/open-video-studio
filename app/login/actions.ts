"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getAuthCallbackUrl } from "@/lib/site-url";

function loginErrorMessage(code?: string) {
  if (code === "email_not_confirmed") return "Please confirm your email address before signing in. Open the latest confirmation email.";
  if (code === "too_many_requests") return "Too many attempts. Wait a few minutes and try again.";
  return "We couldn't sign you in. Check your email and password, then try again.";
}

export async function login(formData: FormData) {
  const email = String(formData.get("email") || "").trim().toLowerCase();
  const password = String(formData.get("password") || "");
  if (!email || !password) redirect("/login?error=" + encodeURIComponent("Enter your email and password."));

  let userId: string | null = null;
  let role: string | null = null;
  let authErrorCode: string | undefined;

  try {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) {
      authErrorCode = error.code;
    } else if (data.user) {
      userId = data.user.id;
      // This is a single database lookup, not another Auth network request.
      const { data: profile } = await supabase.from("profiles").select("role").eq("id", userId).maybeSingle();
      role = profile?.role ?? null;
    }
  } catch {
    redirect("/login?error=" + encodeURIComponent("The sign-in service is temporarily unavailable. Please try again."));
  }

  if (authErrorCode) redirect("/login?error=" + encodeURIComponent(loginErrorMessage(authErrorCode)));
  if (!userId) redirect("/login?error=" + encodeURIComponent("We couldn't complete sign-in. Please try again."));

  revalidatePath("/", "layout");
  redirect(role === "admin" || role === "super_admin" ? "/admin" : "/dashboard");
}

export async function sendOtp(formData: FormData) {
  const email = String(formData.get("email") || "").trim().toLowerCase();
  if (!email) redirect("/login?error=" + encodeURIComponent("Enter your email to receive a verification code."));

  let errorMessage: string | null = null;
  try {
    const supabase = await createClient();
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: { shouldCreateUser: false, emailRedirectTo: getAuthCallbackUrl() }
    });
    if (error) errorMessage = error.message;
  } catch {
    errorMessage = "The email service is temporarily unavailable. Please try again.";
  }
  if (errorMessage) redirect("/login?error=" + encodeURIComponent(errorMessage));
  redirect("/login?message=" + encodeURIComponent("Check your email for the 6-digit sign-in code.") + "&otp=1&email=" + encodeURIComponent(email));
}

export async function verifyOtp(formData: FormData) {
  const email = String(formData.get("email") || "").trim().toLowerCase();
  const token = String(formData.get("token") || "").trim();
  if (!email || !/^\\d{6}$/.test(token)) {
    redirect("/login?error=" + encodeURIComponent("Enter the 6-digit verification code.") + "&otp=1&email=" + encodeURIComponent(email));
  }

  let userId: string | null = null;
  let role: string | null = null;
  let failed = false;
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.verifyOtp({ email, token, type: "email" });
    if (error || !data.user) failed = true;
    else {
      userId = data.user.id;
      const { data: profile } = await supabase.from("profiles").select("role").eq("id", userId).maybeSingle();
      role = profile?.role ?? null;
    }
  } catch {
    failed = true;
  }

  if (failed || !userId) redirect("/login?error=" + encodeURIComponent("That code is invalid or expired. Request a new code.") + "&otp=1&email=" + encodeURIComponent(email));
  revalidatePath("/", "layout");
  redirect(role === "admin" || role === "super_admin" ? "/admin" : "/dashboard");
}

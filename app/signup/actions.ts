"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getAuthCallbackUrl } from "@/lib/site-url";

export async function signup(formData: FormData) {
  const email = String(formData.get("email") || "").trim().toLowerCase();
  const password = String(formData.get("password") || "");
  const displayName = String(formData.get("displayName") || "").trim();
  if (!email || password.length < 8) {
    redirect("/signup?error=Use%20a%20valid%20email%20and%20at%20least%208%20characters");
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: { display_name: displayName },
      emailRedirectTo: getAuthCallbackUrl()
    }
  });
  if (error) redirect("/signup?error=" + encodeURIComponent(error.message));

  // If email confirmation is disabled in Supabase, signUp already returns a
  // session — send the user straight to their dashboard instead of making
  // them wait for an email that will never matter.
  if (data.session) redirect("/dashboard");

  redirect("/signup?message=Check%20your%20email%20to%20confirm%20your%20account");
}

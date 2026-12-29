import Link from "next/link";
import { signup } from "./actions";
import { SubmitButton } from "@/app/components/submit-button";

export default async function Signup({ searchParams }: { searchParams: Promise<{ error?: string; message?: string }> }) {
  const { error, message } = await searchParams;
  return <main className="shell"><nav className="nav"><Link className="brand" href="/"><span className="brandmark">OV</span> Open Video Studio</Link><Link href="/">Home</Link></nav><section className="form"><div className="eyebrow">JOIN THE STUDIO</div><h1>Create account</h1><p className="muted">Your workspace starts here.</p>{error && <p className="error">{error}</p>}{message && <p className="notice">{message}</p>}<form action={signup}><div className="field"><label>Your name</label><input name="displayName" autoComplete="name" /></div><div className="field"><label>Email</label><input name="email" type="email" required autoComplete="email" /></div><div className="field"><label>Password (minimum 8 characters)</label><input name="password" type="password" minLength={8} required autoComplete="new-password" /></div><SubmitButton pendingText="Creating your account…">Create account →</SubmitButton></form><p className="muted">Already registered? <Link href="/login">Sign in</Link></p></section></main>;
}

import Link from "next/link";
import { login, sendOtp, verifyOtp } from "./actions";
import { SubmitButton } from "@/app/components/submit-button";

type LoginSearchParams = { error?: string; message?: string; otp?: string; email?: string };

export default async function Login({ searchParams }: { searchParams: Promise<LoginSearchParams> }) {
  const { error, message, otp, email } = await searchParams;
  const otpMode = otp === "1";

  return (
    <main className="shell auth-shell">
      <nav className="nav">
        <Link className="brand" href="/"><span className="brandmark">OV</span> Open Video Studio</Link>
        <Link href="/">Home</Link>
      </nav>
      <section className="form auth-form" aria-labelledby="login-title">
        <div className="eyebrow">{otpMode ? "EMAIL VERIFICATION" : "WELCOME BACK"}</div>
        <h1 id="login-title">{otpMode ? "Check your email" : "Sign in to your studio"}</h1>
        <p className="muted">{otpMode ? "Enter the latest 6-digit code we sent you." : "Continue creating your next video."}</p>

        {error && <p className="error" role="alert">{error}</p>}
        {message && <p className="notice" role="status">{message}</p>}

        {otpMode ? (
          <form action={verifyOtp}>
            <div className="field">
              <label htmlFor="otp-email">Email address</label>
              <input id="otp-email" name="email" type="email" defaultValue={email || ""} required autoComplete="email" autoCapitalize="none" spellCheck={false} />
            </div>
            <div className="field">
              <label htmlFor="otp-token">6-digit code</label>
              <input id="otp-token" name="token" type="text" inputMode="numeric" pattern="[0-9]{6}" minLength={6} maxLength={6} required autoComplete="one-time-code" placeholder="123456" />
            </div>
            <SubmitButton pendingText="Verifying code…">Verify and sign in →</SubmitButton>
          </form>
        ) : (
          <>
            <form action={login}>
              <div className="field">
                <label htmlFor="login-email">Email address</label>
                <input id="login-email" name="email" type="email" required autoComplete="username" autoCapitalize="none" spellCheck={false} inputMode="email" placeholder="you@example.com" />
              </div>
              <div className="field">
                <label htmlFor="login-password">Password</label>
                <input id="login-password" name="password" type="password" required autoComplete="current-password" placeholder="Enter your password" />
              </div>
              <SubmitButton pendingText="Signing you in…">Sign in →</SubmitButton>
            </form>
            <div className="auth-divider"><span>OR</span></div>
            <form action={sendOtp}>
              <div className="field">
                <label htmlFor="otp-email">Sign in with an email code</label>
                <input id="otp-email" name="email" type="email" required autoComplete="email" autoCapitalize="none" spellCheck={false} inputMode="email" placeholder="you@example.com" />
              </div>
              <SubmitButton pendingText="Sending code…" className="btn">Send one-time code</SubmitButton>
            </form>
          </>
        )}

        <p className="muted auth-foot">
          {otpMode ? <Link href="/login">← Back to password sign in</Link> : <>New to Open Video Studio? <Link href="/signup">Create an account</Link></>}
        </p>
      </section>
    </main>
  );
}

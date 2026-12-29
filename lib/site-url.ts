// Single source of truth for the public site origin used in auth emails.
//
// Why this exists: verification / OTP email links must point at the deployed
// site, never at http://localhost:3000. When a user opens such a link on
// their phone, localhost is their own phone and nothing is listening there,
// so the link fails with ERR_CONNECTION_REFUSED.
//
// Resolution order:
// 1. NEXT_PUBLIC_SITE_URL, unless it is a localhost URL in a production build
//    (that value is only valid for local development).
// 2. The Vercel preview deployment URL, on preview deployments only.
// 3. The production URL fallback below.
const FALLBACK_SITE_URL = "https://open-video-studio-rosy.vercel.app";

function isLocalHost(hostname: string): boolean {
  return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "::1";
}

export function getSiteUrl(): string {
  const configured = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (configured) {
    try {
      const url = new URL(configured);
      if (!isLocalHost(url.hostname) || process.env.NODE_ENV !== "production") {
        return url.origin;
      }
    } catch {
      // Invalid configured value: fall through to the defaults below.
    }
  }

  if (process.env.VERCEL_ENV === "preview" && process.env.VERCEL_URL) {
    return `https://${process.env.VERCEL_URL}`;
  }

  return FALLBACK_SITE_URL;
}

export function getAuthCallbackUrl(): string {
  return `${getSiteUrl()}/auth/callback`;
}

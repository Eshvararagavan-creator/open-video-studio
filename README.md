# Open Video Studio

Open-source creator workspace for planning, producing and assembling AI-assisted videos.

## Stack
- Next.js 16 + React 19 + TypeScript
- Supabase Auth, Postgres and Storage
- Scene-based production workflow designed for long-form output

## Local setup
1. Install Node.js 22 or later.
2. Copy `.env.example` to `.env.local`.
3. Add the Supabase Project URL and publishable key.
4. Run `npm install` and `npm run dev`.

## Provider configuration
- `SARVAM_API_KEY`: Tamil/Indian-language narration (scene-level TTS route is implemented using Sarvam REST API).\n- `SARVAM_TTS_MODEL`: defaults to `bulbul:v3`; `SARVAM_TAMIL_SPEAKER`: defaults to `ratan`. Verify voice suitability in the Sarvam voice studio before production.
- `FAL_KEY`: video provider access (provider adapter still needs implementation and testing).
- `OPENAI_API_KEY`: optional advanced script planning.
- `RENDER_WORKER_URL` and `RENDER_WORKER_TOKEN`: private FFmpeg worker.

Provider keys must be set as server environment variables in your deployment platform. Never commit secrets.

## Current status
The initial application foundation includes sign-up/sign-in, private project dashboard, project creation, deterministic scene-plan generation, project detail view and role-gated admin console.

Not yet end-to-end: AI-backed script generation, external video model generation, production Tamil TTS, durable background queue, FFmpeg cloud rendering, billing/quotas, moderation and operational monitoring. Long videos are designed as scenes assembled together, not as one continuous model output. These integrations require provider credentials and deployment configuration.

## Security
- Project reads and writes are scoped to the authenticated owner and protected by RLS.
- Admin authorization uses the database profile role, not user-editable metadata.
- Never expose Supabase secret/service-role keys or AI provider credentials in browser code.

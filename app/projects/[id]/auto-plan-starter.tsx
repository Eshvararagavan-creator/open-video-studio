"use client";

import { useEffect, useRef } from "react";

export default function AutoPlanStarter({ projectId, generatePlan }: { projectId: string; generatePlan: (formData: FormData) => void }) {
  const formRef = useRef<HTMLFormElement>(null);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;

    // sessionStorage can throw in private/restricted in-app browsers. It must
    // never be allowed to crash the project page during hydration.
    try {
      const key = "open-video-studio:auto-plan:" + projectId;
      if (window.sessionStorage.getItem(key)) return;
      window.sessionStorage.setItem(key, "started");
    } catch {
      // Continue without the optional duplicate-submit guard.
    }

    try {
      formRef.current?.requestSubmit();
    } catch {
      // Keep the project page usable even if automatic submission is blocked.
    }
  }, [projectId]);

  return <form ref={formRef} action={generatePlan} style={{ display: "none" }}>
    <input type="hidden" name="projectId" value={projectId} />
  </form>;
}

"use client";

import { useEffect, useRef } from "react";

export default function AutoPlanStarter({ projectId, generatePlan }: { projectId: string; generatePlan: (formData: FormData) => void }) {
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    const key = "open-video-studio:auto-plan:" + projectId;
    if (sessionStorage.getItem(key)) return;
    sessionStorage.setItem(key, "started");
    formRef.current?.requestSubmit();
  }, [projectId]);
  return <form ref={formRef} action={generatePlan} style={{ display: "none" }}><input type="hidden" name="projectId" value={projectId} /></form>;
}

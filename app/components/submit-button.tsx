"use client";

import { useFormStatus } from "react-dom";
import type { ReactNode } from "react";

// Button that reacts the instant it is tapped: it disables itself and shows
// progress text while the server action runs. Without this, the button looks
// frozen until the server responds, which feels very slow on mobile networks.
export function SubmitButton({
  children,
  pendingText = "Please wait…",
  className = "btn primary",
}: {
  children: ReactNode;
  pendingText?: string;
  className?: string;
}) {
  const { pending } = useFormStatus();
  return (
    <button className={className} type="submit" disabled={pending} aria-disabled={pending}>
      {pending ? pendingText : children}
    </button>
  );
}

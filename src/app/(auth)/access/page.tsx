import type { Metadata } from "next";
import { Suspense } from "react";
import { ApproveAccess } from "@/components/auth/approve-access";

export const metadata: Metadata = {
  title: "Approve agent access · Callsign",
  robots: { index: false },
};

export default function AccessPage() {
  return (
    <Suspense>
      <ApproveAccess />
    </Suspense>
  );
}

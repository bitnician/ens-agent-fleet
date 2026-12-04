import type { Metadata } from "next";
import { Suspense } from "react";
import { ManageShell } from "@/components/manage/manage-shell";

export const metadata: Metadata = { title: "Manage" };

export default function ManagePage() {
  return (
    <Suspense>
      <ManageShell />
    </Suspense>
  );
}

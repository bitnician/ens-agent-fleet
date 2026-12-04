import { Suspense } from "react";
import { VerifyPanel } from "@/components/verify/verify-panel";

export default function VerifyPage() {
  return (
    <Suspense>
      <VerifyPanel />
    </Suspense>
  );
}

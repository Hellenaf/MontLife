"use client";

import React, { Suspense } from "react";
import { ReportsWorkspaceView } from "@/components/modules/reports/ReportsWorkspaceView";

export default function RelatoriosPage() {
  return (
    <Suspense fallback={null}>
      <ReportsWorkspaceView />
    </Suspense>
  );
}

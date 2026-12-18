import React, { Suspense } from "react";
import RoomClient from "./RoomClient";

async function RoomResolver({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code } = await params;
  return <RoomClient rawCode={code} />;
}

function RoomFallback() {
  return (
    <main className="flex-1 flex flex-col items-center justify-center px-4 py-16 text-center space-y-4">
      <div className="w-14 h-14 rounded-2xl border-2 border-[#00F0FF]/50 border-t-[#FF007F] animate-spin shadow-[0_0_24px_rgba(0,240,255,0.28)]" />
      <p className="text-sm font-bold text-[#98A2C3]">جاري تجهيز الغرفة...</p>
    </main>
  );
}

export default function RoomPage({ params }: PageProps<"/room/[code]">) {
  return (
    <Suspense fallback={<RoomFallback />}>
      <RoomResolver params={params} />
    </Suspense>
  );
}

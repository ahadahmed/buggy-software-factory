import { Suspense } from "react";
import { BoardLoader } from "@/components/board-loader";

export default function Home() {
  return (
    <main className="min-h-screen bg-white p-6 font-sans dark:bg-black">
      <h1 className="mb-6 text-2xl font-semibold text-zinc-900 dark:text-zinc-50">
        Job tracker
      </h1>
      {/* BoardLoader reads the URL, which is only known in the browser. */}
      <Suspense>
        <BoardLoader />
      </Suspense>
    </main>
  );
}

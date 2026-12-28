import Link from "next/link";

export default function Home() {
  return (
    <main className="mx-auto max-w-xl p-6">
      <h1 className="text-2xl font-semibold">Swingscore</h1>
      <p className="mt-2 text-sm text-gray-600">
        Live scoring for West Coast Swing contests. Judges score on their phones from private links, the chief judge decides who goes
        through, and finals are placed with Relative Placement.
      </p>
      <div className="mt-6 flex flex-wrap gap-3">
        <Link href="/demo" className="inline-block rounded bg-blue-700 px-4 py-2 font-medium text-white">
          Try the demo
        </Link>
        <Link href="/contests" className="inline-block rounded border border-gray-300 px-4 py-2 font-medium text-gray-900">
          Organiser: open contests
        </Link>
      </div>
      <p className="mt-3 text-xs text-gray-500">The demo uses made-up dancers and runs in your browser. No sign-in needed.</p>
    </main>
  );
}

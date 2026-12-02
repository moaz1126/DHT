import Link from 'next/link';

export default function GlobalNotFound() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 p-6">
      <div className="max-w-md rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-sm">
        <h1 className="text-xl font-bold text-slate-900">Page Not Found</h1>
        <p className="mt-2 text-xs text-slate-500">
          The requested hospital portal route could not be found.
        </p>
        <Link
          href="/en"
          className="mt-5 inline-block rounded-xl bg-green-600 px-4 py-2 text-xs font-semibold text-white hover:bg-green-700"
        >
          Go to Hospital Portal
        </Link>
      </div>
    </main>
  );
}

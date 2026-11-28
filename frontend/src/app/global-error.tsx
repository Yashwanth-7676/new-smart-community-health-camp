"use client";

export default function GlobalErrorBoundary({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en" className="dark">
      <body className="flex min-h-screen items-center justify-center bg-[#080d18] p-6 font-sans text-[#f4f8ff]">
        <div className="w-full max-w-md rounded-2xl border border-white/15 bg-[#111e30] p-8 text-center">
          <h1 className="text-xl font-bold">Application Recovery Required</h1>
          <p className="mt-2 text-sm text-[#b0bfd4]">
            A critical rendering error occurred. Your authentication and medical data
            remain protected.
          </p>
          <button
            type="button"
            onClick={reset}
            className="mt-5 rounded-xl bg-[#2563eb] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#3b82f6]"
          >
            Recover Application
          </button>
        </div>
      </body>
    </html>
  );
}

import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto max-w-lg p-6 pt-24">
      <h1 className="text-3xl">There&apos;s no page here</h1>
      <p className="mt-2" lang="hi">यह पृष्ठ उपलब्ध नहीं है।</p>
      <Link href="/" className="btn btn-primary mt-6">
        Today / आज
      </Link>
    </main>
  );
}

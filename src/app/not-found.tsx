import Link from "next/link";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-md py-20 text-center">
      <p className="mono text-sm text-faint">404</p>
      <h1 className="mt-2 text-2xl font-semibold tracking-tight">
        Nothing here
      </h1>
      <p className="mt-3 text-dim">
        That page does not exist, or the game is not in the catalog yet.
      </p>
      <Link href="/" className="btn-ghost mt-6">
        Back to the catalog
      </Link>
    </div>
  );
}

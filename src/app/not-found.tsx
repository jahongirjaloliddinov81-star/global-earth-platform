import Link from "next/link";

export default function NotFound() {
  return (
    <main className="grid h-full place-items-center p-8 text-center">
      <div>
        <h1 className="text-xl font-semibold">This page does not exist</h1>
        <Link href="/" className="btn mt-4">Back to the Earth</Link>
      </div>
    </main>
  );
}

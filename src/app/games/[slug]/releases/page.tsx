import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ReleaseList, ReleasesSkeleton } from "@/components/release-history";
import { getSlugs } from "@/lib/catalog";
import { findGameSubject, releasesMetadata } from "@/lib/releases";

type Props = { params: Promise<{ slug: string }> };

export function generateStaticParams() {
  return getSlugs().map((slug) => ({ slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const subject = findGameSubject(slug);
  return subject ? releasesMetadata(subject) : {};
}

export default function GameReleasesPage({ params }: Props) {
  return (
    <Suspense fallback={<ReleasesSkeleton />}>
      <Content params={params} />
    </Suspense>
  );
}

async function Content({ params }: Props) {
  const { slug } = await params;
  const subject = findGameSubject(slug);
  if (!subject) notFound();
  return <ReleaseList subject={subject} />;
}

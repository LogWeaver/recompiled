import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ReleaseList, ReleasesSkeleton } from "@/components/release-history";
import { getEmulatorSlugs } from "@/lib/catalog";
import { findEmulatorSubject, releasesMetadata } from "@/lib/releases";

type Props = { params: Promise<{ slug: string }> };

export function generateStaticParams() {
  return getEmulatorSlugs().map((slug) => ({ slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const subject = findEmulatorSubject(slug);
  return subject ? releasesMetadata(subject) : {};
}

export default function EmulatorReleasesPage({ params }: Props) {
  return (
    <Suspense fallback={<ReleasesSkeleton />}>
      <Content params={params} />
    </Suspense>
  );
}

async function Content({ params }: Props) {
  const { slug } = await params;
  const subject = findEmulatorSubject(slug);
  if (!subject) notFound();
  return <ReleaseList subject={subject} />;
}

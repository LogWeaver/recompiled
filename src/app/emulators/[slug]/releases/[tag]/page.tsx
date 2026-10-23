import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import {
  ReleaseDetail,
  ReleasesSkeleton,
} from "@/components/release-history";
import { getRelease } from "@/lib/catalog";
import {
  decodeTag,
  findEmulatorSubject,
  releaseMetadata,
  releaseParams,
} from "@/lib/releases";

type Props = { params: Promise<{ slug: string; tag: string }> };

export function generateStaticParams() {
  return releaseParams("emulator");
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug, tag } = await params;
  const subject = findEmulatorSubject(slug);
  const record = subject && getRelease(subject.lock, decodeTag(tag));
  return subject && record ? releaseMetadata(subject, record) : {};
}

export default function EmulatorReleasePage({ params }: Props) {
  return (
    <Suspense fallback={<ReleasesSkeleton />}>
      <Content params={params} />
    </Suspense>
  );
}

async function Content({ params }: Props) {
  const { slug, tag } = await params;
  const subject = findEmulatorSubject(slug);
  if (!subject) notFound();
  const record = getRelease(subject.lock, decodeTag(tag));
  if (!record) notFound();
  return <ReleaseDetail subject={subject} record={record} />;
}

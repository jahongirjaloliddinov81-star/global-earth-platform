import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { SECTIONS } from "@/lib/sections";
import { Panel } from "@/panels/Panel";
import { DICTIONARIES } from "@/i18n/dictionaries";

const find = (id: string) => SECTIONS.find((s) => s.id === id && s.path !== "/");

export const generateStaticParams = () => SECTIONS.filter((s) => s.path !== "/").map((s) => ({ section: s.id }));

export async function generateMetadata({ params }: PageProps<"/[section]">): Promise<Metadata> {
  const s = find((await params).section);
  return s ? { title: DICTIONARIES.en[s.id], description: s.about } : {};
}

export default function SectionPage({ params }: PageProps<"/[section]">) {
  return <Suspense><Section params={params} /></Suspense>;
}

async function Section({ params }: Pick<PageProps<"/[section]">, "params">) {
  const s = find((await params).section);
  if (!s) notFound();
  return <Panel id={s.id} />;
}

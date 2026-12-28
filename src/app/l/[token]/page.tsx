import type { Metadata } from "next";
import { LinkView } from "./link-view";

export async function generateMetadata({ params }: { params: Promise<{ token: string }> }): Promise<Metadata> {
  const { token } = await params;
  // Its own manifest, so an icon added to the home screen opens this link, full screen.
  return { title: "Swingscore", robots: { index: false, follow: false }, manifest: `/l/${encodeURIComponent(token)}/manifest.webmanifest` };
}

export default async function PrivateLinkPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <LinkView token={token} />;
}

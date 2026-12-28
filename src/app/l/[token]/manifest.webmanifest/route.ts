/**
 * Each private link gets its own web app manifest, so "Add to Home Screen" opens this link rather than the
 * home page. The token is already in the page's address; nothing else is revealed here.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const path = `/l/${encodeURIComponent(token)}`;
  const manifest = {
    name: "Swingscore",
    short_name: "Swingscore",
    id: path,
    start_url: path,
    scope: path,
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#26302c",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml" }
    ]
  };
  return new Response(JSON.stringify(manifest), {
    headers: { "Content-Type": "application/manifest+json", "Cache-Control": "no-store", "X-Robots-Tag": "noindex" }
  });
}

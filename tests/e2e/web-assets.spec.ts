import { expect, test } from "@playwright/test";

const pngAssets = [
  ["/favicon-16x16.png", 16, 16],
  ["/favicon-32x32.png", 32, 32],
  ["/apple-touch-icon.png", 180, 180],
  ["/icon-192.png", 192, 192],
  ["/icon-512.png", 512, 512],
  ["/icon-maskable-512.png", 512, 512],
  ["/social-preview.png", 1200, 630]
] as const;

test("production metadata references the complete local web asset suite", async ({
  page,
  request
}) => {
  const securityConsole: string[] = [];
  page.on("console", (message) => {
    if (/content security policy|securityerror/i.test(message.text())) {
      securityConsole.push(message.text());
    }
  });
  await page.goto("/");

  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
    "href",
    "https://career.quintelier.dev/"
  );
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute(
    "href",
    "./site.webmanifest"
  );
  await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute(
    "href",
    "./apple-touch-icon.png"
  );
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute(
    "content",
    "#7256bb"
  );
  await expect(page.locator('meta[property="og:image"]')).toHaveAttribute(
    "content",
    "https://career.quintelier.dev/social-preview.png"
  );
  await expect(page.locator('meta[name="twitter:image"]')).toHaveAttribute(
    "content",
    "https://career.quintelier.dev/social-preview.png"
  );
  expect(securityConsole).toEqual([]);

  const mimeChecks = [
    ["/favicon.ico", /^image\/(?:x-icon|vnd\.microsoft\.icon)$/],
    ["/favicon.svg", /^image\/svg\+xml$/],
    ["/site.webmanifest", /^application\/manifest\+json$/],
    ["/site.nl-BE.webmanifest", /^application\/manifest\+json$/],
    ["/site.fr-BE.webmanifest", /^application\/manifest\+json$/],
    ["/site.de-BE.webmanifest", /^application\/manifest\+json$/],
    ["/robots.txt", /^text\/plain$/],
    ["/sitemap.xml", /^application\/xml|^text\/xml$/],
    ["/.well-known/security.txt", /^text\/plain$/],
    ["/security.txt", /^text\/plain$/]
  ] as const;
  for (const [assetPath, mimeType] of mimeChecks) {
    const response = await request.get(assetPath);
    expect(response.status()).toBe(200);
    expect(response.headers()["content-type"]).toMatch(mimeType);
  }

  for (const [assetPath, width, height] of pngAssets) {
    const response = await request.get(assetPath);
    expect(response.status()).toBe(200);
    expect(response.headers()["content-type"]).toMatch(/^image\/png$/);
    const dimensions = await page.evaluate(
      async ({ path }) =>
        new Promise<{ width: number; height: number }>((resolve, reject) => {
          const image = new Image();
          image.onload = () =>
            resolve({
              width: image.naturalWidth,
              height: image.naturalHeight
            });
          image.onerror = () => reject(new Error("Image decode failed"));
          image.src = path;
        }),
      { path: assetPath }
    );
    expect(dimensions).toEqual({ width, height });
  }

  const security = await (await request.get("/.well-known/security.txt")).text();
  expect(security).toContain(
    "Contact: https://github.com/sujithq/career/security/advisories/new"
  );
  expect(security).toContain(
    "Canonical: https://career.quintelier.dev/.well-known/security.txt"
  );
});

test("manifest resolves every declared icon locally", async ({ request }) => {
  const manifestResponse = await request.get("/site.webmanifest");
  expect(manifestResponse.ok()).toBe(true);
  const manifest = (await manifestResponse.json()) as {
    name: string;
    short_name: string;
    start_url: string;
    scope: string;
    display: string;
    background_color: string;
    theme_color: string;
    icons: Array<{
      src: string;
      sizes: string;
      type: string;
      purpose: string;
    }>;
  };

  expect(manifest).toMatchObject({
    name: "Career Atlas",
    short_name: "Career Atlas",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#f7f8fa",
    theme_color: "#7256bb"
  });
  expect(manifest.icons.map((icon) => icon.purpose).sort()).toEqual(
    ["any", "any", "maskable"].sort()
  );
  for (const icon of manifest.icons) {
    const response = await request.get(icon.src);
    expect(response.ok()).toBe(true);
    expect(response.headers()["content-type"]).toMatch(/^image\/png$/);
  }
});

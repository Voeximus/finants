import type { NextConfig } from "next";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const isGithubPages = process.env.GITHUB_PAGES === "true";

let appVersion = "dev";
try {
  const versionPath = join(process.cwd(), "public", "version.json");
  if (existsSync(versionPath)) {
    const parsed = JSON.parse(readFileSync(versionPath, "utf8")) as { version?: string };
    if (parsed.version) appVersion = parsed.version;
  }
} catch {
  // fallback to "dev"
}

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  env: {
    NEXT_PUBLIC_APP_VERSION: appVersion,
  },
  ...(isGithubPages
    ? {
        output: "export",
        basePath: "/finants",
        trailingSlash: true,
        images: { unoptimized: true },
      }
    : {}),
};

export default nextConfig;

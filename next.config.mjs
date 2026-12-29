/** @type {import('next').NextConfig} */
const nextConfig = {
  output: "export",
  trailingSlash: true,
  images: { unoptimized: true },
  // `npm run lint:js` (eslint.config.mjs) is the JavaScript gate, in CI and in CONTRIBUTING.md rule 5. Without this,
  // next build would run ESLint a second time over part of the tree and warn that the Next plugin is missing.
  eslint: { ignoreDuringBuilds: true },
};

export default nextConfig;

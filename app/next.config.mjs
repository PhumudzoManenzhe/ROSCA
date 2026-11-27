/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // The program IDL lives at the repo root so the on-chain and off-chain halves
  // share one artifact. It is imported, not read at runtime, so no file tracing
  // configuration is needed.
  experimental: {
    externalDir: true,
  },
};

export default nextConfig;

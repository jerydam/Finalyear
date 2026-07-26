/** @type {import('next').NextConfig} */
const nextConfig = {
  // Type errors fail the build. The codebase currently typechecks clean, so
  // suppressing them here would only hide regressions.
  typescript: {
    ignoreBuildErrors: false,
  },
  images: {
    unoptimized: true,
  },
}

export default nextConfig

/** @type {import('next').NextConfig} */
const nextConfig = {
  // Keep the local development cache separate from production builds.
  // This prevents `next build` (used before deployment) from overwriting
  // chunks that a running `next dev` server is still serving.
  distDir: process.env.NODE_ENV === "development" ? ".next-dev" : ".next",
  // Windows local builds cannot always create pnpm symlinks for standalone output.
  // Production keeps standalone; set NEXT_DISABLE_STANDALONE=1 only for local verification.
  output: process.env.NEXT_DISABLE_STANDALONE === "1" ? undefined : "standalone",
  // HTML 禁止长期缓存：Next 静态页默认 s-maxage=31536000，微信 webview 会一直用旧页面，
  // 导致登录流程更新后用户端迟迟不生效。静态资源（_next/static 带 hash）不受影响。
  async headers() {
    return [
      {
        source: "/((?!_next/).*)",
        headers: [{ key: "Cache-Control", value: "private, no-cache, must-revalidate" }]
      }
    ];
  }
};

export default nextConfig;

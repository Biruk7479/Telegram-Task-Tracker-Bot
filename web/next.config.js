/** @type {import('next').NextConfig} */
const nextConfig = {
  env: {
    NEXT_PUBLIC_API_URL: process.env.NEXT_PUBLIC_API_URL,
  },
  // The Android app is served from public/app/: the APK downloads as an app
  // file, and the version file is never cached so updates show up at once.
  async headers() {
    return [
      {
        source: '/app/:file*.apk',
        headers: [
          { key: 'Content-Type', value: 'application/vnd.android.package-archive' },
          { key: 'Content-Disposition', value: 'attachment' },
          { key: 'Cache-Control', value: 'public, max-age=31536000, immutable' },
          // No 'Accept-Ranges: none' here: Vercel still adds 'bytes', and Chrome
          // goes by that. The download page fetches and checks the file itself
          // instead (lib/apkDownload.ts).
        ],
      },
      {
        source: '/app/latest.json',
        headers: [{ key: 'Cache-Control', value: 'no-store, max-age=0' }],
      },
    ];
  },
};

module.exports = nextConfig;

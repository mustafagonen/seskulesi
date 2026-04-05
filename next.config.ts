import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  env: {
    NEXTAUTH_URL: "https://seskulesi.netlify.app",
    NEXTAUTH_SECRET: "ses-kulesi-super-secret-key-change-in-production",
    GOOGLE_CLIENT_ID: "445385749921-1o30rin7a63r38jp1holbcq99nt0pscc.apps.googleusercontent.com",
    GOOGLE_CLIENT_SECRET: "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",
  },
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'lh3.googleusercontent.com',
      },
      {
        protocol: 'https',
        hostname: '*.googleusercontent.com',
      },
    ],
  },
  experimental: {
    serverActions: {
      allowedOrigins: ['localhost:3000', '*.netlify.app'],
    },
  },
};

export default nextConfig;

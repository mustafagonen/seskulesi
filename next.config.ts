import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  env: {
    // NextAuth & Google
    NEXTAUTH_URL: process.env.NEXTAUTH_URL || "https://seskulesi.netlify.app",
    NEXTAUTH_SECRET: "ses-kulesi-super-secret-key-change-in-production",
    GOOGLE_CLIENT_ID: "445385749921-1o30rin7a63r38jp1holbcq99nt0pscc.apps.googleusercontent.com",
    GOOGLE_CLIENT_SECRET: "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",
    
    // Firebase (Sunucu tarafında çalışması için kritik!)
    NEXT_PUBLIC_FIREBASE_API_KEY: "AIzaSyADarY2T-Yb6lZ-jIpVN873mYNaXifPzkQ",
    NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: "ses-kulesi.firebaseapp.com",
    NEXT_PUBLIC_FIREBASE_PROJECT_ID: "ses-kulesi",
    NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET: "ses-kulesi.firebasestorage.app",
    NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID: "445385749921",
    NEXT_PUBLIC_FIREBASE_APP_ID: "1:445385749921:web:8dd2c43f52ff4ade1607e0",
    NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID: "G-BBNPHE23W5",

    // LiveKit (Sesli iletişim için kritik!)
    NEXT_PUBLIC_LIVEKIT_URL: "wss://ses-kulesi2-ut5a93rt.livekit.cloud",
    LIVEKIT_API_KEY: "APInrkPPTJBAHBV",
    LIVEKIT_API_SECRET: "BV6UZISKJT1fIt1IpM0RdFqAPmBblBlysKZ6GWi98kd"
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

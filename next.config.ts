import type { NextConfig } from 'next';
import { fileURLToPath } from 'node:url';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;

const config: NextConfig = {
  images: {
    remotePatterns: supabaseUrl
      ? [new URL('/storage/v1/object/public/event-images/**', supabaseUrl)]
      : [],
  },
  turbopack: {
    root: fileURLToPath(new URL('.', import.meta.url)),
  },
};

export default config;

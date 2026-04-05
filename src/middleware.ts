import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

// NOTE: next-auth v4 middleware is different from v5.
// We handle protection in layouts/pages directly.
// This middleware only handles basic routing.
export async function middleware(request: NextRequest) {
  return NextResponse.next();
}

export const config = {
  matcher: [],
};

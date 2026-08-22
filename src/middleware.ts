import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Sadece ana sayfadayken (/) oturum kontrolü yap
  if (pathname === '/') {
    const hasSession =
      request.cookies.has('next-auth.session-token') ||
      request.cookies.has('__Secure-next-auth.session-token');

    if (hasSession) {
      return NextResponse.redirect(new URL('/lobby', request.url));
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/'],
};

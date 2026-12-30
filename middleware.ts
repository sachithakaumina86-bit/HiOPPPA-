import { NextResponse, type NextRequest } from 'next/server';

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Strictly match lowercase /management only so /Management never redirects to itself.
  if (pathname === '/management' || pathname.startsWith('/management/')) {
    const url = request.nextUrl.clone();
    url.pathname = `/Management${pathname.slice('/management'.length)}`;
    return NextResponse.redirect(url, 307);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/management', '/management/:path*'],
};

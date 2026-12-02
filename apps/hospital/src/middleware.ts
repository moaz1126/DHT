import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

const SUPPORTED_LOCALES = ['en', 'ar'] as const;

export function middleware(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  if (
    pathname.startsWith('/api') ||
    pathname.startsWith('/_next') ||
    pathname.includes('.')
  ) {
    return NextResponse.next();
  }

  const hasLocale = SUPPORTED_LOCALES.some(
    (loc) => pathname === `/${loc}` || pathname.startsWith(`/${loc}/`)
  );

  if (hasLocale) {
    const activeLoc = pathname.startsWith('/ar') ? 'ar' : 'en';
    const response = NextResponse.next();
    response.cookies.set('dht_locale', activeLoc, { path: '/', maxAge: 31536000 });
    return response;
  }

  const cookieLocale = request.cookies.get('dht_locale')?.value;
  const preferredLocale = cookieLocale === 'ar' ? 'ar' : 'en';

  const targetPath = pathname === '/' ? `/${preferredLocale}` : `/${preferredLocale}${pathname}`;
  const url = request.nextUrl.clone();
  url.pathname = targetPath;
  url.search = search;
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ['/((?!api|_next/static|_next/image|favicon.ico).*)'],
};

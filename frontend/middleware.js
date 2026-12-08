import { NextResponse } from 'next/server';
import { resolveHostRoute } from './lib/hostRouting';
import { CLIENT_ID_HEADER, clientIdForShop } from './lib/appClientId';

// Admin pages get the App Bridge key of the store's own app (main app or an early-access app).
// Any client-sent value of the header is dropped first.
async function requestHeadersFor(request, pathname) {
  const headers = new Headers(request.headers);
  headers.delete(CLIENT_ID_HEADER);
  if (pathname === '/admin' || pathname.startsWith('/admin/')) {
    const shop = request.nextUrl.searchParams.get('shop');
    if (shop) headers.set(CLIENT_ID_HEADER, await clientIdForShop(shop));
  }
  return headers;
}

export async function middleware(request) {
  const host      = request.headers.get('host') || '';
  const pathname  = request.nextUrl.pathname;
  const isProd    = process.env.NODE_ENV === 'production';

  const result = resolveHostRoute({ host, pathname, isProduction: isProd });

  if (result.action === 'notFound') {
    return new NextResponse(null, { status: 404 });
  }

  if (result.action === 'rewrite') {
    const url = request.nextUrl.clone();
    url.pathname = result.to;
    const headers = await requestHeadersFor(request, result.to);
    return NextResponse.rewrite(url, { request: { headers } });
  }

  const headers = await requestHeadersFor(request, pathname);
  return NextResponse.next({ request: { headers } });
}

export const config = {
  matcher: [
    /*
     * Match every path EXCEPT:
     *  - _next/static  (compiled client bundles)
     *  - _next/image   (Next.js image optimisation)
     *  - favicon.ico, robots.txt, sitemap.xml
     *  - files with common static extensions
     */
    '/((?!_next/static|_next/image|favicon\\.ico|robots\\.txt|sitemap\\.xml|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|css|js|woff2?|ttf|eot)).*)',
  ],
};

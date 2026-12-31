import { NextResponse } from 'next/server';

export function proxy() {
  const response = NextResponse.next();

  response.headers.set('Cross-Origin-Opener-Policy', 'same-origin');
  response.headers.set('Cross-Origin-Embedder-Policy', 'require-corp');

  return response;
}

export const config = {
  matcher: ['/projects/algolens/:path*', '/_next/static/:path*'],
};

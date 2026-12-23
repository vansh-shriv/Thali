import type { MetadataRoute } from 'next';
import { env } from '../server/env';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: '*',
      allow: '/',
      disallow: ['/api/', '/today', '/eat', '/move', '/progress', '/settings', '/setup', '/reset-password', '/welcome'],
    },
    sitemap: `${env.appUrl}/sitemap.xml`,
  };
}

import type { MetadataRoute } from 'next';
import { env } from '../server/env';

export default function sitemap(): MetadataRoute.Sitemap {
  return ['', '/sign-up', '/privacy', '/terms'].map((path) => ({ url: `${env.appUrl}${path}` }));
}

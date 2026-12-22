import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/today',
    name: 'Thali',
    short_name: 'Thali',
    description: 'Track meals, exercise and weight, planned around Indian vegetarian food.',
    start_url: '/today',
    scope: '/',
    display: 'standalone',
    background_color: '#1d4a37',
    theme_color: '#1d4a37',
    categories: ['health', 'food', 'lifestyle'],
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
    shortcuts: [
      { name: 'Add food', url: '/today?add=food', icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }] },
      { name: 'Weigh in', url: '/today?add=weight', icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }] },
    ],
  };
}

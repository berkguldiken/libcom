import type { MetadataRoute } from 'next'

export default function manifest(): MetadataRoute.Manifest {
    return {
        name: 'Libcom - Manga Reader',
        short_name: 'Libcom',
        description: 'Your Library of Comics',
        start_url: '/',
        display: 'standalone',
        background_color: '#141414',
        theme_color: '#4da8ff',
        orientation: 'portrait-primary',
        icons: [
            {
                src: '/logo_32.png',
                sizes: '32x32',
                type: 'image/png',
            },
            {
                src: '/logo_192.png',
                sizes: '192x192',
                type: 'image/png',
                purpose: 'any',
            },
            {
                src: '/logo_512.png',
                sizes: '512x512',
                type: 'image/png',
                purpose: 'any',
            },
            {
                src: '/logo_512.png',
                sizes: '512x512',
                type: 'image/png',
                purpose: 'maskable',
            },
        ],
    }
}

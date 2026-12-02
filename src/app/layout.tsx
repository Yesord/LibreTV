import type { Metadata, Viewport } from 'next';
import Script from 'next/script';
import './globals.css';
import './cinema-motion.css';
import { Providers } from '@/components/providers';
import { CinemaMotion } from '@/components/cinema-motion';

export const metadata: Metadata = {
  metadataBase: new URL('https://video.yesord.top'),
  title: {
    default: 'NolenTV - 免费在线视频搜索与观看平台',
    template: '%s - NolenTV',
  },
  description:
    'NolenTV 是一个免费的在线视频搜索平台，无广告、安全，提供来自多个视频源的内容搜索与观看服务，无需注册即可使用。',
  manifest: '/manifest.webmanifest',
  openGraph: {
    type: 'website',
    url: 'https://video.yesord.top/',
    title: 'NolenTV - 免费在线视频搜索与观看平台',
    description: '搜索并观看来自多个视频源的内容，支持多种设备，无需注册即可使用。',
    images: ['https://imgbed.yesord.top/file/video/1745978022654_xiangsufeng_dianshiji.png'],
  },
  icons: {
    icon: [
      { url: 'https://imgbed.yesord.top/file/video/1745978022654_xiangsufeng_dianshiji.png' },
      { url: '/favicon.ico', sizes: '48x48' },
      { url: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { url: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
    ],
    apple: [
      { url: 'https://imgbed.yesord.top/file/video/1745978022654_xiangsufeng_dianshiji.png' },
      { url: '/icons/apple-touch-icon.png', sizes: '180x180', type: 'image/png' },
    ],
  },
};

export const viewport: Viewport = {
  themeColor: '#07090f',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN" suppressHydrationWarning>
      <head>
        {/* 首屏前同步主题，避免亮暗闪烁 */}
        <script
          dangerouslySetInnerHTML={{
            __html:
              "(function(){try{var t=localStorage.getItem('libretv-theme')||'dark';var d=t==='dark'||(t==='system'&&window.matchMedia('(prefers-color-scheme: dark)').matches);document.documentElement.classList.toggle('dark',d);}catch(e){}})()",
          }}
        />
      </head>
      <body>
        <CinemaMotion />
        <Providers>{children}</Providers>
        <Script id="LA_COLLECT" src="https://sdk.51.la/js-sdk-pro.min.js" strategy="afterInteractive" />
        <Script id="LA_INIT" strategy="afterInteractive">
          {`if (typeof window !== 'undefined' && window.LA) { window.LA.init({ id: "3K8TNtkRfbY6ZTCK", ck: "3K8TNtkRfbY6ZTCK" }); }`}
        </Script>
      </body>
    </html>
  );
}

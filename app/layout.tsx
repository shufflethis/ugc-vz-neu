import type { Metadata } from "next";
import "@fontsource-variable/inter";
import { GeistSans } from 'geist/font/sans'
import { GeistMono } from 'geist/font/mono'
import "./globals.css";
import Footer from "@/src/components/FooterNew";
import SiteHeader from "./components/SiteHeader";
import PromoBanner from "./components/PromoBanner";
import MotionProvider from "./components/motion/MotionProvider";
import WebMcpAgentLayer from "./components/WebMcpAgentLayer";
import PublicOnly from './components/PublicOnly';
import SiteAnalytics from './components/SiteAnalytics';
import { getActivePromo } from './lib/platform-pricing';
import { ToastContainer } from 'react-toastify';
import 'react-toastify/dist/ReactToastify.css';

const fbDomainVerification = (
  process.env.FACEBOOK_DOMAIN_VERIFICATION || '6ph84xad5h7jz8aunru7ey7736mpfd'
).trim();

const pinterestDomainVerification = (
  process.env.PINTEREST_DOMAIN_VERIFICATION || 'f17b0f1089fb23e252559937bae58aaa'
).trim();

export const metadata: Metadata = {
  metadataBase: new URL("https://ugc-vz.de"),
  title: {
    default: "UGC VZ: Creator-Kampagnen nach Views für Marken in DACH",
    template: "%s | UGC VZ",
  },
  description: "Creator-Kampagnen, die Marken nach geprüften Views bezahlen, mit fester Budget-Obergrenze. Kein Abo, 15 % Servicegebühr im Budget enthalten, 0 % für Creator.",
  applicationName: "UGC VZ",
  manifest: "/site.webmanifest",
  category: "Marketing",
  keywords: "UGC VZ, Creator Kampagnen, Pay per View UGC, UGC Creator Deutschland, User Generated Content, Creator Plattform DACH, TikTok Kampagnen, Instagram Reels Creator",
  authors: [{ name: "UGC VZ, track by track GmbH" }],
  creator: "track by track GmbH",
  publisher: "track by track GmbH",
  formatDetection: {
    email: false,
    address: false,
    telephone: false,
  },
  openGraph: {
    title: "UGC VZ: Creator-Kampagnen nach Views für Marken in DACH",
    description: "Du legst Preis pro 1.000 Views und Budget-Obergrenze fest. Creator posten auf TikTok und Instagram. Bezahlt werden nur geprüfte Views.",
    url: "https://ugc-vz.de",
    siteName: "UGC VZ",
    locale: "de_DE",
    type: "website",
    images: [
      {
        url: "https://ugc-vz.de/og-image.png",
        width: 1200,
        height: 630,
        alt: "UGC VZ: Creator-Kampagnen nach Views",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "UGC VZ: Creator-Kampagnen nach Views für Marken in DACH",
    description: "Creator-Kampagnen nach geprüften Views mit fester Budget-Obergrenze. Kein Abo, 0 % Gebühr für Creator.",
    images: ["https://ugc-vz.de/og-image.png"],
    creator: "@Ugc_Vz",
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-video-preview': -1,
      'max-image-preview': 'large',
      'max-snippet': -1,
    },
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="de" suppressHydrationWarning className={`${GeistSans.variable} ${GeistMono.variable}`}>
      <head>
        {fbDomainVerification && (
          <meta name="facebook-domain-verification" content={fbDomainVerification} />
        )}
        {pinterestDomainVerification && (
          <meta name="p:domain_verify" content={pinterestDomainVerification} />
        )}
        {/* Optional Dark Mode (Light Mode remains default) + Locale lang sync before first paint */}
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var t=localStorage.getItem('ugcvz-theme');if(t==='dark'){document.documentElement.classList.add('dark');document.documentElement.style.colorScheme='dark';}var p=location.pathname||'';if(p==='/en'||p.indexOf('/en/')===0){document.documentElement.lang='en';}else if(p==='/zh'||p.indexOf('/zh/')===0){document.documentElement.lang='zh-Hans';}}catch(e){}})();`,
          }}
        />
        {/* Best-Practice Favicons & App Icons (SVG + Multi-Res ICO + PNG + Apple + PWA Manifest) */}
        <link rel="icon" href="/favicon.ico?v=2" sizes="any" />
        <link rel="icon" href="/favicon.svg?v=2" type="image/svg+xml" />
        <link rel="icon" type="image/png" href="/favicon-96x96.png?v=2" sizes="96x96" />
        <link rel="icon" type="image/png" href="/favicon-32x32.png?v=2" sizes="32x32" />
        <link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png?v=2" />
        <meta name="apple-mobile-web-app-title" content="UGC VZ" />
        <meta name="theme-color" content="#06458F" />
      </head>
      <body className="flex flex-col min-h-screen bg-white text-[#202124] antialiased">
        <MotionProvider>
          <PublicOnly>
            <PromoBanner initialPromo={getActivePromo(new Date())} />
            <SiteHeader />
          </PublicOnly>
          <main className="relative isolate flex-grow">
            {children}
          </main>
          <PublicOnly>
            <Footer />
            <ToastContainer position="top-center" autoClose={3000} hideProgressBar={false} />
            {/* WebMCP: Agent-Tools via navigator.modelContext (rendert nichts) */}
            <WebMcpAgentLayer />
          </PublicOnly>
        </MotionProvider>
        <SiteAnalytics />
      </body>
    </html>
  )
}

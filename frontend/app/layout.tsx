import type { Metadata, Viewport } from 'next'
import { JetBrains_Mono, Red_Hat_Display, Red_Hat_Text } from 'next/font/google'
import { Analytics } from '@vercel/analytics/next'
import { Toaster } from 'sonner'
import { MotionProvider } from '@/components/motion-provider'
import './globals.css'

const redHatText = Red_Hat_Text({
  subsets: ['latin'],
  variable: '--font-red-hat-text',
})

const redHatDisplay = Red_Hat_Display({
  subsets: ['latin'],
  variable: '--font-red-hat-display',
})

const jetbrainsMono = JetBrains_Mono({ 
  subsets: ['latin'],
  variable: '--font-jetbrains-mono',
})

export const metadata: Metadata = {
  title: 'ResultChain | Student Result Management',
  description: 'Cryptographically secured student result management system with verifiable transcripts',
  icons: {
    icon: [
      {
        url: '/icon-light-32x32.png',
      },
      {
        url: '/icon.svg',
        type: 'image/svg+xml',
      },
    ],
    apple: '/apple-icon.png',
  },
}

export const viewport: Viewport = {
  themeColor: '#211D1A',
  colorScheme: 'dark',
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="en" className="bg-background">
      <body className={`${redHatText.variable} ${redHatDisplay.variable} ${jetbrainsMono.variable} font-sans antialiased min-h-screen`}>
        <MotionProvider>{children}</MotionProvider>
        <Toaster 
          theme="dark"
          position="top-right"
          toastOptions={{ style: { background: 'var(--popover)', color: 'var(--foreground)', borderColor: 'var(--gold)' } }}
        />
        {process.env.NODE_ENV === 'production' && <Analytics />}
      </body>
    </html>
  )
}

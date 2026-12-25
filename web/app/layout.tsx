import type { Metadata } from 'next'
import { Inter } from 'next/font/google'
import AppearancePanel from '@/components/AppearancePanel'
import LoginGate from '@/components/LoginGate'
import './globals.css'

const inter = Inter({ subsets: ['latin'] })

export const metadata: Metadata = {
  title: 'Lizen · shared tasks',
  description: 'Track your productivity with gamification',
  robots: { index: false, follow: false },
}

// Applied before the first paint so the chosen card style, colours and dark
// mode (which the pages save) never flash in late.
const boot = `try{var d=document.documentElement;d.dataset.surface=localStorage.getItem('surfaceStyle')||'blur';d.dataset.palette=localStorage.getItem('colorTheme')||'classic';if(localStorage.getItem('darkMode')==='true')d.classList.add('dark')}catch(e){}`

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="en" data-surface="blur" data-palette="classic" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: boot }} />
      </head>
      <body className={inter.className}>
        <div className="backdrop-layer" aria-hidden="true" />
        <LoginGate>{children}</LoginGate>
        <AppearancePanel />
      </body>
    </html>
  )
}

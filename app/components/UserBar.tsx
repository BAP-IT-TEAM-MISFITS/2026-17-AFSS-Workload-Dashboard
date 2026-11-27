'use client'
import { useSession, signOut } from 'next-auth/react'
import { usePathname } from 'next/navigation'
import Image from 'next/image'
import { useOperationBrand } from './OperationBrand'
import HelpVideo from './HelpVideo'

const logos = {
  1: { src: '/logo-redmen.png', alt: 'Redmen Fire Protection Management', width: 439, height: 169 },
  10: { src: '/logo-evacuation.png', alt: 'Adair Evacuation Consultants', width: 1535, height: 591 },
  8: { src: '/logo-fire-audits.png', alt: 'Adair Fire Audits & Certification', width: 1500, height: 425 },
} as const

export default function UserBar() {
  const { data: session } = useSession()
  const pathname = usePathname()
  const { operation } = useOperationBrand()
  const logo = logos[operation]

  if (!session || pathname === '/login') return null

  return (
    <header className="app-masthead">
      <div className="masthead-sparks" aria-hidden="true">
        {Array.from({ length: 7 }, (_, index) => <span key={index} />)}
      </div>
      <div className="masthead-identity">
        <span className="masthead-monogram" aria-hidden="true">AF</span>
        <div className="min-w-0">
          <span className="masthead-eyebrow">RED ADAIR / TECHNICAL</span>
          <div className="masthead-title">AFSS Control Desk</div>
        </div>
      </div>
      <div className="masthead-logos">
        {operation === 1 ? (
          <div className="masthead-redmen">
            <Image src={logo.src} alt={logo.alt} width={logo.width} height={logo.height} />
            <Image src={logo.src} alt="" aria-hidden="true" width={logo.width} height={logo.height} className="masthead-redmen-white" />
          </div>
        ) : (
          <Image
            src={logo.src}
            alt={logo.alt}
            width={logo.width}
            height={logo.height}
            className="masthead-logo"
          />
        )}
      </div>
      <div className="masthead-account">
        <span className="masthead-account-label">SIGNED IN</span>
        <span className="truncate min-w-0">{session.user?.email}</span>
        <HelpVideo />
        <button
          onClick={() => signOut({ callbackUrl: '/login' })}
          className="masthead-signout"
        >
          Sign out
        </button>
      </div>
    </header>
  )
}

import React from 'react'

interface IconProps {
  size?: number
}

function Svg({ size = 14, children }: { size?: number; children: React.ReactNode }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      style={{ flex: '0 0 auto' }}
    >
      {children}
    </svg>
  )
}

export function OrchestrateIcon({ size }: IconProps) {
  return (
    <Svg size={size}>
      <circle cx="8" cy="3" r="1.75" />
      <circle cx="3.2" cy="12.2" r="1.75" />
      <circle cx="12.8" cy="12.2" r="1.75" />
      <path d="M7.1 4.6 4.1 10.6M8.9 4.6l3 6M5 12.2h6" />
    </Svg>
  )
}

export function LeaderIcon({ size }: IconProps) {
  return (
    <Svg size={size}>
      <path d="M8 1.8 9.8 5.6 14 6.2l-3 2.9.7 4.1L8 11.2l-3.7 2 .7-4.1-3-2.9 4.2-.6z" />
    </Svg>
  )
}

export function PoolIcon({ size }: IconProps) {
  return (
    <Svg size={size}>
      <path d="M8 2 2.2 5 8 8l5.8-3z" />
      <path d="M2.2 8.2 8 11.2l5.8-3" />
      <path d="M2.2 11.4 8 14.4l5.8-3" />
    </Svg>
  )
}

export function WorktreeIcon({ size }: IconProps) {
  return (
    <Svg size={size}>
      <circle cx="4.2" cy="3.5" r="1.5" />
      <circle cx="4.2" cy="12.5" r="1.5" />
      <circle cx="11.8" cy="6.2" r="1.5" />
      <path d="M4.2 5v6M4.2 9.5c0-2 7.6-1 7.6-1.8" />
    </Svg>
  )
}

export function PlanIcon({ size }: IconProps) {
  return (
    <Svg size={size}>
      <path d="M3 4h10M3 8h6M3 12h4" />
      <path d="m11.5 9.5 1 2 2 1-2 1-1 2-1-2-2-1 2-1z" />
    </Svg>
  )
}

export function GraphIcon({ size }: IconProps) {
  return (
    <Svg size={size}>
      <rect x="5.8" y="1.8" width="4.4" height="3.2" rx="1" />
      <rect x="1.5" y="10.8" width="4.4" height="3.2" rx="1" />
      <rect x="10.1" y="10.8" width="4.4" height="3.2" rx="1" />
      <path d="M8 5v2.8M3.7 10.8V8.4c0-.3.3-.6.6-.6h7.4c.3 0 .6.3.6.6v2.4" />
    </Svg>
  )
}

export function RepoIcon({ size }: IconProps) {
  return (
    <Svg size={size}>
      <path d="M2 4.2c0-.8.6-1.4 1.4-1.4h3.2l1.2 1.4h4.8c.8 0 1.4.6 1.4 1.4v6.2c0 .8-.6 1.4-1.4 1.4H3.4c-.8 0-1.4-.6-1.4-1.4z" />
    </Svg>
  )
}

export function VerifyGateIcon({ size }: IconProps) {
  return (
    <Svg size={size}>
      <path d="M8 1.8 13 3.8v4c0 3.2-2.1 5.6-5 6.4-2.9-.8-5-3.2-5-6.4v-4z" />
      <path d="m5.8 8.2 1.6 1.6 3-3.2" />
    </Svg>
  )
}

export function ProviderIcon({ size }: IconProps) {
  return (
    <Svg size={size}>
      <rect x="4" y="4" width="8" height="8" rx="1.4" />
      <path d="M6.2 1.8V4M9.8 1.8V4M6.2 12v2.2M9.8 12v2.2M1.8 6.2H4M1.8 9.8H4M12 6.2h2.2M12 9.8h2.2" />
    </Svg>
  )
}

export function SandboxIcon({ size }: IconProps) {
  return (
    <Svg size={size}>
      <rect x="3" y="7" width="10" height="7" rx="1.5" />
      <path d="M5.2 7V5a2.8 2.8 0 0 1 5.6 0v2" />
    </Svg>
  )
}

export function SwarmIcon({ size }: IconProps) {
  return (
    <Svg size={size}>
      <path d="M2.5 4.5h8.2l-1.8-1.8M13.5 11.5H5.3l1.8 1.8" />
    </Svg>
  )
}

export function DiffIcon({ size }: IconProps) {
  return (
    <Svg size={size}>
      <path d="M8 2.8v4.4M5.8 5h4.4M5.8 11.5h4.4" />
    </Svg>
  )
}

export function ChatArrowIcon({ size }: IconProps) {
  return (
    <Svg size={size}>
      <path d="M3 8h9.5M9 4.5 12.5 8 9 11.5" />
    </Svg>
  )
}

export function GlobeIcon({ size }: IconProps) {
  return (
    <Svg size={size}>
      <circle cx="8" cy="8" r="5.8" />
      <ellipse cx="8" cy="8" rx="2.6" ry="5.8" />
      <path d="M2.4 8h11.2M3.6 4.8h8.8M3.6 11.2h8.8" />
    </Svg>
  )
}

export function DiffBoxIcon({ size }: IconProps) {
  return (
    <Svg size={size}>
      <rect x="2.2" y="2.2" width="11.6" height="11.6" rx="1.6" />
      <path d="M8 4.8v3.6M6.2 6.6h3.6M6.2 10.8h3.6" />
    </Svg>
  )
}

export function TerminalBoxIcon({ size }: IconProps) {
  return (
    <Svg size={size}>
      <rect x="2.2" y="2.6" width="11.6" height="10.8" rx="1.6" />
      <path d="m4.8 6 2 2-2 2M8.4 10h2.8" />
    </Svg>
  )
}

export function SwarmBubbleIcon({ size }: IconProps) {
  return (
    <Svg size={size}>
      <path d="M2.8 7.5c0-2.8 2.3-4.9 5.2-4.9s5.2 2.1 5.2 4.9-2.3 4.9-5.2 4.9c-.8 0-1.6-.2-2.3-.5l-2.4.8.6-2.2c-.7-.8-1.1-1.9-1.1-3z" />
      <path d="M6.4 6.2h3.6M6 8.8h3.6M7.4 5.2l-.6 4.6M9.6 5.2 9 9.8" />
    </Svg>
  )
}

/**
 * Hexagonal crystalline elemental emblem [Ax · 08] for sidebar and compact brand slots.
 */
export function AxCrystalIcon({ size = 24 }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      style={{ flex: '0 0 auto', display: 'block' }}
    >
      <polygon
        points="12,1.8 20.8,6.9 20.8,17.1 12,22.2 3.2,17.1 3.2,6.9"
        fill="rgba(56, 189, 248, 0.14)"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="miter"
      />
      <polygon
        points="12,5 17.8,8.4 17.8,15.6 12,19 6.2,15.6 6.2,8.4"
        fill="none"
        stroke="rgba(125, 211, 252, 0.36)"
        strokeWidth="0.9"
      />
      <path
        d="M8.8 15.6 12 7.8l3.2 7.8M9.9 13.2h4.2"
        stroke="currentColor"
        strokeWidth="1.65"
        strokeLinecap="square"
        strokeLinejoin="miter"
      />
      <circle cx="17.8" cy="6.2" r="1.45" fill="#2dd4bf" />
    </svg>
  )
}

import type { ReactNode } from 'react'

/** Shared observability glyph; its owner supplies the accessible label. */
export function AxiorenIcon({
  size = 16,
  className,
}: {
  size?: number | undefined
  className?: string | undefined
}): ReactNode {
  return (
    <svg
      width={size}
      height={size}
      className={className}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={1}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M2 12.5l3-4 2.5 2.5L13 4.5" />
      <path d="M10.5 4.5H13V7" />
      <path d="M2 14.5h12" />
    </svg>
  )
}

/** Sidebar navigation glyph for the Node Harness workspace panel. */

import type { ReactNode } from 'react'
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'

/**
 * Render a crisp connected-nodes icon sized to the sidebar's request.
 * @param props - sidebar icon runtime share.
 * @returns SVG icon element.
 */
export function NodeHarnessIcon({ size }: PropsRuntime<'sidebar.panellist'>): ReactNode {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
    >
      <rect x="1.5" y="2.5" width="4.5" height="4" rx="1" stroke="currentColor" strokeWidth="1.3" />
      <rect x="10" y="1.5" width="4.5" height="4" rx="1" stroke="currentColor" strokeWidth="1.3" />
      <rect x="10" y="10.5" width="4.5" height="4" rx="1" stroke="currentColor" strokeWidth="1.3" />
      <path
        d="M6 4.5H7.8C8.4 4.5 8.8 4.1 8.8 3.5H10M6 4.5H7.2C7.9 4.5 8.3 5 8.3 5.7V11.5C8.3 12.1 8.7 12.5 9.3 12.5H10"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

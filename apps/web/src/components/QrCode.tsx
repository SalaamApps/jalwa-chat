import { qrModulesOf } from '@jalwa/shared/signInSlips'
import { useMemo } from 'react'

type Props = { value: string; label: string; className?: string }

// Squares of quiet white around the code, which scanners need to find it
const QUIET_MODULES = 4

/** A QR code as an SVG, black on white, one square per dark module, sharp at any size and when printed. */
const QrCode = ({ value, label, className }: Props) => {
  const modules = useMemo(() => qrModulesOf(value), [value])
  const size = modules.length + QUIET_MODULES * 2

  return (
    <svg
      className={className}
      viewBox={`0 0 ${size} ${size}`}
      role='img'
      aria-label={label}
      shapeRendering='crispEdges'
    >
      <rect width={size} height={size} fill='#fff' />
      {modules.flatMap((row, rowIndex) =>
        row.map((isDark, columnIndex) =>
          isDark ? (
            <rect
              key={`${rowIndex}-${columnIndex}`}
              x={columnIndex + QUIET_MODULES}
              y={rowIndex + QUIET_MODULES}
              width={1}
              height={1}
              fill='#000'
            />
          ) : null,
        ),
      )}
    </svg>
  )
}

export default QrCode

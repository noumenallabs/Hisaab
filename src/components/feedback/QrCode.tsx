import { useMemo } from "react"
import { encode } from "uqr"

export function QrCode({
  value,
  size = 168,
  label = "Payment QR code",
  className = "",
}: {
  value: string
  size?: number
  label?: string
  className?: string
}) {
  const qr = useMemo(() => {
    if (!value) return null
    try {
      return encode(value, { ecc: "M", border: 2 })
    } catch {
      return null
    }
  }, [value])

  if (!qr) return null

  const { size: matrixSize, data } = qr
  const paths: string[] = []
  for (let y = 0; y < matrixSize; y++) {
    const row = data[y]
    for (let x = 0; x < matrixSize; x++) {
      if (row[x]) {
        paths.push(`M${x} ${y}h1v1h-1z`)
      }
    }
  }

  return (
    <svg
      role="img"
      aria-label={label}
      data-qr-value={value}
      width={size}
      height={size}
      viewBox={`0 0 ${matrixSize} ${matrixSize}`}
      shapeRendering="crispEdges"
      className={`rounded-xl bg-white p-1.5 border border-hair ${className}`}
    >
      <rect width={matrixSize} height={matrixSize} fill="#ffffff" />
      <path d={paths.join("")} fill="#0f172a" />
    </svg>
  )
}

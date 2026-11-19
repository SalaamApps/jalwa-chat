import type { ComponentProps } from 'react'

type Variant = 'primary' | 'secondary' | 'danger' | 'ghost'

type Props = ComponentProps<'button'> & {
  variant?: Variant
  busy?: boolean
}

const VARIANT_CLASSES: Record<Variant, string> = {
  primary: 'bg-accent-600 text-white hover:bg-accent-700',
  secondary: 'border border-zinc-300 bg-white text-zinc-900 hover:bg-zinc-50',
  danger: 'border border-red-200 bg-white text-red-700 hover:bg-red-50',
  ghost: 'text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900',
}

const Button = ({
  className = '',
  variant = 'secondary',
  busy = false,
  disabled,
  type = 'button',
  children,
  ...props
}: Props) => (
  <button
    className={`inline-flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-md px-3 text-sm font-medium whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-600 disabled:cursor-not-allowed disabled:opacity-50 ${VARIANT_CLASSES[variant]} ${className}`}
    type={type}
    disabled={disabled || busy}
    {...props}
  >
    {busy ? 'Working…' : children}
  </button>
)

export default Button

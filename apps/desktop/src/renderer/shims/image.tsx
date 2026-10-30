import type { ComponentProps } from 'react'

type Props = Omit<ComponentProps<'img'>, 'src'> & { src: string | { src: string }; priority?: boolean; unoptimized?: boolean }

/** `next/image` for the desktop app: a plain image, since files are local. */
export default function Image({ src, priority, unoptimized, ...props }: Props) {
  void unoptimized
  // eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text -- alt comes through props
  return <img {...props} src={typeof src === 'string' ? src : src.src} fetchPriority={priority ? 'high' : undefined} />
}

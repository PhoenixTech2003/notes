# App icon

The source artwork is `src/app/icon.svg`: a cream sheet with a folded corner and
red margin on the app's charcoal background. The sign-in page and workspace
header reuse this same asset through `AppIcon`.

Next.js automatically registers `icon.svg`, `favicon.ico`, `apple-icon.png`, and
`manifest.webmanifest` from `src/app/`. The manifest references the 192px and
512px PNGs in `public/icons/` for home-screen and app icons.

After editing the SVG, regenerate the raster assets from the repository root
using ImageMagick:

```sh
magick -background none -density 768 src/app/icon.svg -resize 512x512 -depth 8 public/icons/icon-512.png
magick public/icons/icon-512.png -resize 192x192 public/icons/icon-192.png
magick public/icons/icon-512.png -background '#1f2124' -alpha remove -alpha off -resize 180x180 src/app/apple-icon.png
magick public/icons/icon-512.png -define icon:auto-resize=48,32,16 src/app/favicon.ico
```

The Apple icon uses an opaque square background so the device can apply its
own corner mask. The favicon includes 16px, 32px, and 48px images.

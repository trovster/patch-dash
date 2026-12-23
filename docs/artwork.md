# Patch Dash artwork

## Fabrics

Felt, corduroy, knitting, wood and hessian are copies, in `public/assets/textures/`. They come from [Bobble Up](https://github.com/trovster/bobble-up/blob/main/docs/artwork.md): to change one, change it there and copy it here. Each has a pale colour map, which the game tints, and a normal map (`_n`).

Everything else in the picture, Patch and Denim included, is made in code: see `src/view/`.

## Logo

You need Blender 5.3 and `cwebp`. The letters are the game's own font, made from the npm package:

```sh
uv run --no-project --with fonttools --with brotli --with skia-pathops python -c "
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont, OverlapMode
f = TTFont('node_modules/@fontsource-variable/grandstander/files/grandstander-latin-wght-normal.woff2'); f.flavor = None
instantiateVariableFont(f, {'wght': 700}, overlap=OverlapMode.REMOVE).save('/tmp/grandstander-700.ttf')"
blender -b --factory-startup --python-exit-code 1 -P scripts/logo.py -- /tmp/grandstander-700.ttf
cwebp -q 88 -alpha_q 90 -m 6 brand/logo.png -o public/assets/ui/logo.webp
```

## Icons and social card

```sh
npm run dev        # in one terminal
npm run artwork    # in another (add a URL if the dev server isn't on port 5173: node scripts/artwork.mjs URL)
```

- **Icons** (`public/assets/ui/`) are just Patch's face. They are square and full-bleed, because iOS and Android cut their own corners. Look at `favicon-32.png` after a change: his orange patch should still be clear.
- **The social card** (`public/assets/img/og-image.jpg`) is Patch leaping off a spring in 1-1, with the logo and tagline. It finds the spring by its place in the level, so look at the card after changing that level.

## Launch images

`npm run startup` makes `public/assets/startup/`, and needs Pillow. They aren't committed: the workflow makes them before each build. The matching `<link>` tags are in `index.html`, so add new devices to both.

The page background, `#splash`, the launch images, the manifest and `theme-color` all use `#1f4a3a`, and the logo is the same size in each. If you change one, change them all.

# Paper Round artwork

Everything here is generated. You need ImageMagick, and Playwright's headless Chromium or Chrome.

```sh
npm run dev        # in one terminal
npm run artwork    # in another (add a URL if the dev server isn't on port 5173: node scripts/artwork.mjs URL)
npm run startup    # launch images, which need Pillow
```

- **The logo** (`public/assets/ui/logo.webp`) comes from `brand/logo.html`: the game's own headline lettering, with a bicycle wheel for the *o*, and the tagline. It has an edge of paper around it, so that it can be read over a black house.
- **Icons** (`public/assets/ui/`) come from `brand/icon.svg`, a rolled-up paper. They are square and full-bleed, because iOS and Android cut their own corners.
- **The social card** (`public/assets/img/og-image.jpg`) is the logo over the same moment of the first Thursday every time. The bot from the tests rides there. If the street changes, look at the card again: another moment might be better.
- **Launch images** (`public/assets/startup/`) aren't committed: the workflow makes them before each build. The matching `<link>` tags are in `index.html`, so add new devices to both.

The page background, `#splash`, the launch images, the manifest and `theme-color` all use `#f4f4f4`, and the logo is the same size in each. If you change one, change them all.

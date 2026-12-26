# Documentation site

VitePress builds the English and Korean documentation from `content/`. This is a standalone package; it does not install React Native or build a native app.

```sh
cd website
npm ci --ignore-scripts
npm run dev
npm run build
npm run preview
```

The site uses `/nitro-webview/` as its base for GitHub Pages. Open the URL printed by VitePress with that base. Markdown links use `.md`; generated HTML links use `.html` so direct requests work on static hosting.

After changing public types, run `npm run reference:generate` and review both generated type pages. Add a new page to the menu in `.vitepress/site.mts`.

The build also writes `llms.txt`, `llms-full.txt`, and a Markdown copy of each page. It rejects stale type excerpts, missing prop/method documentation, missing translations, and broken built links or anchors.

The Documentation workflow installs only this package and uploads a site artifact on pull requests. A push to `main` that changes the site, `src`, or the workflow publishes it to GitHub Pages. To publish `main` again without a change, run the workflow by hand. Pull requests do not publish.

The version and peer ranges in the root README and the installation pages come from the root `package.json`. After changing peer ranges, run `node scripts/doc-versions.mjs --write` from the repository root; CI fails when they differ. `yarn version-packages` updates them for a release. Update the migration guide by hand.

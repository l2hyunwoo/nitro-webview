# Documentation site

VitePress builds the English and Korean documentation from `content/`. This is a standalone package; it does not install React Native or build a native app.

```sh
cd website
npm ci --ignore-scripts
npm run dev
npm run build
npm run preview
```

The site uses `/nitro-webview/next/` as its base for GitHub Pages. Open the URL printed by VitePress with that base. Markdown links use `.md`; generated HTML links use `.html` so direct requests work on static hosting.

CI also compares the public API with `api/*.json`. After an intended API change, update the snapshot of each package you changed, from the repository root:

```sh
node scripts/compare-public-api.mjs --package react-native --snapshot write
node scripts/compare-public-api.mjs --package nitro-ui --snapshot write
```

A new export counts as stable. If it is internal or experimental, add it to `content/reference/stability.md` and its Korean page.

After changing public types, run `npm run reference:generate` and review both generated type pages. Add a new page to the menu in `.vitepress/site.mts`.

The build also writes `llms.txt`, `llms-full.txt`, and a Markdown copy of each page. It rejects stale type excerpts, missing prop/method/event documentation, unknown exports on the stability page, missing translations, and broken built links or anchors.

The Documentation workflow installs only this package and uploads a site artifact on pull requests. Pull requests and merges do not publish. When npm accepts a version from `next`, **Publish next** starts the workflow on `main`, which publishes the docs of that version under `/next/`. To publish a docs fix before the next release, follow [Publishing on `main`](https://github.com/l2hyunwoo/nitro-webview/blob/main/website/README.md#publishing).

On `next`, the docs describe the 1.0 prerelease. After changing peer ranges, run `node scripts/doc-versions.mjs --write` from the repository root. It copies versions from the package manifests to the package READMEs and the installation and platform pages; CI fails when they differ. `yarn version-packages` runs it for a release. Update the migration guide by hand.

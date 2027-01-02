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

The version and peer ranges in the root README and the installation pages come from the root `package.json`. After changing peer ranges, run `node scripts/doc-versions.mjs --write` from the repository root; CI fails when they differ. `yarn version-packages` updates them for a release. Update the migration guide by hand.

## Publishing

Pull requests and merges only build and check the site. The public site changes when a version is published to npm:

- `/nitro-webview/` shows the docs of the `latest` version of `nitro-webview`.
- `/nitro-webview/next/` shows the docs of the `next` version of `@nitro-webview/react-native`.

After npm accepts a version, the release workflow starts the Documentation workflow on `main`. It builds both parts from their release tags, so docs merged after a release wait for the next one. If the publish fails, the site does not change.

### Publish a docs fix before the next release

1. Merge the fix into `main`, or into `next` for the prerelease docs. This keeps it in later versions.
2. Copy only that commit to the branch `docs/v<version>` of the published version. If the branch exists on GitHub, use `git switch "docs/v$version"` instead of creating it.

   ```sh
   git fetch origin --tags
   version=$(npm view nitro-webview dist-tags.latest)
   git switch --no-track -c "docs/v$version" "v$version"
   git cherry-pick -x <commit>
   git push origin "docs/v$version"
   ```

   For the prerelease docs, use the prerelease version:

   ```sh
   version=$(npm view @nitro-webview/react-native dist-tags.next)
   ```

3. Start the workflow. It uses the `docs/v<version>` branch instead of the tag.

   ```sh
   gh workflow run documentation.yml --ref main
   ```

The branch may change only `website/`; the workflow stops otherwise. The next release has its own tag, so the branch is no longer used after it.

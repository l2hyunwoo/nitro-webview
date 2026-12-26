# Changesets

Run `yarn changeset` from the repository root for changes that need a package release.
Select `@nitro-webview/react-native`, choose patch, minor, or major, and describe the change.
Commit the generated file with your change. Documentation and CI-only changes do not need a release.

This branch is in prerelease mode with the `next` tag, so versions are `1.0.0-next.N`.
Run `yarn changeset status --since origin/next` to review pending releases.
The private example app is not versioned or published.

Pushes to `next` open or update the version pull request, which consumes changesets and generates `packages/react-native/CHANGELOG.md`.
After CI passes for the merged commit, the package is published to npm under `next`, with a tag and a GitHub prerelease. See [Contributing](../.github/CONTRIBUTING.md) if CI blocks it.
`yarn version-packages` changes local files for inspection. Do not commit that preview.
Do not run `changeset publish`; the Publish next workflow builds and verifies the package before publication.

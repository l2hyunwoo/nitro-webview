# Contributing

- Open pull requests for 1.x against `next`.
- For a change that needs a release, add a [changeset](../.changeset/README.md).
- The iOS checks of CI are in [`scripts/ci/ios.sh`](../scripts/ci/ios.sh). Run one step with `scripts/ci/ios.sh <step>`.

## Releases from `next`

Merging the version pull request starts the **Publish next** workflow. Its **Require CI** job waits up to 90 minutes for CI on the merged commit. Only the iOS job can use a signed local result under the conditions below. Results of the pull request or of another commit do not count. Right before npm publish, the workflow checks again that no CI job failed.

CI runs one push to `next` at a time, so keep this order:

1. Wait until CI for the earlier commits on `next` finishes.
2. Merge the version pull request.
3. Do not merge anything else into `next` until CI for that commit finishes. Another merge cancels CI that has not started yet.

### When Require CI fails

Nothing is published yet. The job summary names the CI job and links to the CI run.

| Summary                               | What to do                                                                                                         |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `<job>: failure`                      | If the cause is temporary, rerun the failed CI jobs. If the code is wrong, fix it in a new pull request to `next`. |
| `<job>: cancelled` or `CI: cancelled` | Rerun CI. GitHub also cancels a waiting run when a newer commit reaches `next`.                                    |
| `no runner picked up the job`         | Rerun the failed CI jobs. For iOS, see the local result rules below.                                               |
| `Timed out`                           | Wait until CI finishes. Rerun it if a job failed.                                                                  |

After CI passes for the same commit, rerun the failed jobs of **Publish next**:

```sh
gh run rerun <ci-run-id> --failed       # only when CI must run again
gh run watch <ci-run-id>
gh run rerun <publish-run-id> --failed
```

Do not rerun **Publish next** when a newer commit on `next` already contains the fix. The push of that commit publishes the version by itself if no changesets are pending. If the fix has a changeset, merge the next version pull request.

### Use a local result for the iOS job

The latest attempt of the newest CI run for the release commit on `next` determines whether a maintainer can start local checks. At least 10 minutes must have passed since GitHub created the iOS job. It must have no assigned runner and no steps, and meet one of these conditions:

- The job is still queued.
- GitHub cancelled the job and recorded `not acquired by Runner` in its annotations.

A new attempt must meet these conditions even if GitHub cancelled an earlier attempt without assigning a runner. If the latest job is missing, has started or lacks evidence that it is unassigned, wait for GitHub. All other required jobs must pass on GitHub. An iOS failure in any attempt for the commit rules out a local result.

Right before publishing, the workflow checks again for up to 5 minutes. If GitHub has assigned a runner, the workflow waits for the iOS job to pass. It stops if the check times out. This limit does not shorten the 10-minute wait.

Check out the release commit, then run:

```sh
node scripts/ci/local.mjs run <commit>
node scripts/ci/local.mjs sign <result directory> --key ~/.ssh/nitro-webview-ci
node scripts/ci/local.mjs upload <result directory>
```

- `run` uses a new checkout, an empty home directory and the versions in `scripts/ci/.tool-versions`. It needs Apple silicon, that Xcode and `gh`. If builds on the Mac share a queue, pass its command with `--slot` and its directory with `--queue`. When a slot opens, the command checks that the same iOS job still qualifies before starting the build.
- `sign` must be run by hand in a terminal. It shows the repository, commit, version and result from the file that it signs, and asks for confirmation. Only then does the Touch ID window open.
- `upload` adds the result and the log to the `ci-evidence` branch. **Require CI** polls once a minute while the job qualifies and the public key is configured. If that job has already stopped, rerun the failed jobs of **Publish next**. The commit status `macOS (local)` is only for readers.

The Touch ID window itself does not show what is signed. Approve only a window that opens right after you confirmed `sign`, and cancel every other one. A signature says that the maintainer vouches for the result. It does not prove that the checks ran.

Without a signature nothing fails: **Require CI** keeps waiting for GitHub.

If the iOS job fails after the version was published, CI opens an issue. It does not change npm or the tag.

### Set up the signing key

The key stays in the Secure Enclave and asks for Touch ID each time. The file in `~/.ssh` only points to it.

```sh
sc_auth create-ctk-identity -l nitro-webview-ci -k p-256-ne -t bio
cd "$(mktemp -d)" && ssh-keygen -w /usr/lib/ssh-keychain.dylib -K -N ""
mv id_ecdsa_sk_rk ~/.ssh/nitro-webview-ci
mv id_ecdsa_sk_rk.pub ~/.ssh/nitro-webview-ci.pub
gh variable set LOCAL_CI_PUBLIC_KEY --env npm --repo l2hyunwoo/nitro-webview \
  --body "$(cut -d' ' -f1,2 ~/.ssh/nitro-webview-ci.pub)"
```

Without this variable, local results do not count.

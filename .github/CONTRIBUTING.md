# Contributing

- Open pull requests for 1.x against `next`.
- For a change that needs a release, add a [changeset](../.changeset/README.md).
- The iOS checks of CI are in [`scripts/ci/ios.sh`](../scripts/ci/ios.sh). Run one step with `scripts/ci/ios.sh <step>`.

## Releases from `next`

Merging the version pull request starts the **Publish next** workflow. Its **Require CI** job waits up to 90 minutes until every CI job has passed for the merged commit. Results of the pull request or of another commit do not count.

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
| `no runner picked up the job`         | Rerun the failed CI jobs.                                                                                          |
| `Timed out`                           | Wait until CI finishes. Rerun it if a job failed.                                                                  |

After CI passes for the same commit, rerun the failed jobs of **Publish next**:

```sh
gh run rerun <ci-run-id> --failed       # only when CI must run again
gh run watch <ci-run-id>
gh run rerun <publish-run-id> --failed
```

Do not rerun **Publish next** when a newer commit on `next` already contains the fix. The push of that commit publishes the version by itself if no changesets are pending. If the fix has a changeset, merge the next version pull request.

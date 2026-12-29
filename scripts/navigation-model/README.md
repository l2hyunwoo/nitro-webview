# Navigation decisions on Android

`NavigationDecisions.tla` checks the decision class while `onShouldStartLoadWithRequest` is set.
The unit test `NitroWebViewNavigationModelTest` takes the paths of the model on the real `NitroWebViewNavigationDecisions.kt`.

## What is checked

Safety:

- An immediate allow or a reopen callback requires an allow from the hook. A saved approval can pass only the same URL.
- A request gets at most one immediate allow or one reopen callback from its answer. A matching main-frame request consumes the saved approval once.
- The first answer of a request counts, before, during or after the wait, on any thread.
- After `cancel()`, a newer main-frame navigation that asks the hook, or a different page reported to `onPageStarted`, a late answer cannot reopen the replaced request or spend its approval.
- A subframe answer cannot trigger a reopen callback.

Liveness: if the hook allows a main-frame navigation and nothing replaces it, the decision returns true or invokes the reopen callback. This assumes that the main thread keeps running and that a thread inside `resolve` finishes the call. It does not assume that the hook answers.

## Run

You need Python 3.9, Java 17 and [TLC 1.7.4](https://github.com/tlaplus/tlaplus/releases/download/v1.7.4/tla2tools.jar) at `~/.cache/tlaplus/tla2tools-1.7.4.jar` or in `TLA2TOOLS`. The script checks its SHA-256. `--self-test` also needs `kotlinc` on the `PATH` or in `KOTLINC`. The workflow pins version 2.3.21, the Kotlin version of the example app.

```sh
python3 scripts/navigation-model/run.py              # check the model and compare the committed test paths
python3 scripts/navigation-model/run.py --write      # write the test paths after a change of the model
python3 scripts/navigation-model/run.py --self-test  # inject known defects; every one must be found
python3 scripts/navigation-model/run.py --wide       # three requests, safety only, slow
```

Exit code 0 means the check holds, 1 that it does not, and 2 that a tool failed. The workflow **Navigation model** runs the first and third commands. The unit test runs with the other Android unit tests and does not need TLC.

## Model and code

| Model | Code |
| --- | --- |
| `Ask`, `UseApproval` | `decide`, up to the end of `ask` or its early `return true` |
| `WaitAnswered`, `WaitFinished`, `WaitTimedOut` | the last critical section of `Answer.await` |
| `Hold` | `decide` after `await` returned null |
| `Answer`, then `Post` | `Answer.resolve`: its lock, then `runOnMain` |
| `Finish` | `Answer.finish` |
| `RunLate` | the queued answer calls `reopen` on approval. The replay simulates whether that callback clears the approval |
| `Cancel` | `cancel`, from `goBack`, `goForward`, `reload`, `stopLoading`, a `source` change and `destroy` |
| `Commit` | The history index or URL read by `WebViewEngine.committedPage` changes |
| `PageStarted` | `onPageStarted` compares the current snapshot with the held request’s snapshot |

Only `true` counts as an allow. A handler that throws, rejects or gives another value blocks it. `shouldStartLoadBridge.ts` turns every such result into `false`, and `Answer.resolve` does the same for a missing value. In the model this rule is one constant, `OTHER_RESULT` in `run.py`. If the rule changes, change the constant and run the script with `--write`.

The model has no step for a call of the hook that throws in `ask`. `throwingHook` in the replay checks that case directly: `decide` blocks the URL and a later allow changes nothing.

The replay compares the held request, its approval, the queued late answers and the reopen callback counts after each step. There are two ways to run it:

- `--self-test` compiles the class with `LockSteps.kt`, which stops a thread before and after each lock without a change of the source. All answers of a request start when the hook is asked and wait before the lock until their step. The main thread waits after the end of `await`, before `held = current`. So the injected defects do not depend on random timing.
- The Android unit test uses the compiled class, where a thread cannot be stopped at a lock. There, a race test adds random timing for an answer at the end of the wait. It is not exhaustive, and no injected defect relies on it.

## Bound

- Model: two requests with two answers each, two URLs and two pages. `--wide` has three requests with one answer each.
- Test paths: every step for one request with two answers and for two requests with one answer each. States that allow the same steps from then on count as one.

Not covered: setting, replacing or removing the hook while a request is open, the handler code in TypeScript, the engine code around the class, and the behavior of the real WebView. The model treats documents with the same history index and URL as one page. A commit can precede the start notification. In that gap, a late answer can still invoke the callback. The model does not check whether the engine accepts that callback, retries it on page start, or loads a URL in the intended document.

This model covers Android. `test_everyShortSequenceCallsEachHandlerOnce` runs every short order of calls on the real class instead.

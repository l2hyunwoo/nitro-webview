# Navigation decisions on Android

`NavigationDecisions.tla` models who decides whether a navigation opens while `onShouldStartLoadWithRequest` is set.
The unit test `NitroWebViewNavigationModelTest` takes the paths of the model on the real `NitroWebViewNavigationDecisions.kt`.

## What is checked

Safety:

- WebView loads a URL only if the hook allowed that request, or allowed the same URL late.
- An allow opens the URL once: at once, or by opening it again later. The reopened URL passes once without a second question.
- The first answer of a request counts, before, during or after the wait, on any thread.
- After `cancel()`, a newer main-frame navigation or a new page, a late answer changes nothing.
- A subframe is never opened again.

Liveness: if the hook allows a main-frame navigation and nothing replaces it, the URL opens. This assumes that the main thread keeps running and that a thread inside `resolve` finishes the call. It does not assume that the hook answers.

## Run

You need Python 3.9, Java 17 and [TLC 1.7.4](https://github.com/tlaplus/tlaplus/releases/download/v1.7.4/tla2tools.jar) at `~/.cache/tlaplus/tla2tools-1.7.4.jar` or in `TLA2TOOLS`. The script checks its SHA-256. `--self-test` also needs `kotlinc`.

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
| `RunLate` | the action given to `runOnMain`, and `WebViewEngine.reopenNavigation` with `location.href` or `loadUrl` |
| `Cancel` | `cancel`, from `goBack`, `goForward`, `reload`, `stopLoading`, a `source` change and `destroy` |
| `PageStarted` | `onPageStarted` with `WebViewEngine.committedPage` |

The rule for a handler that gives no boolean, throws or rejects is one constant, `OTHER_RESULT` in `run.py`. When `shouldStartLoadBridge.ts` and `Answer.resolve` change that rule, change the constant and run the script with `--write`.

The replay compares the held request, its approval, the queued late answers and the reopened URLs after each step. The main thread cannot be stopped between the end of the wait and `held = current`, so a separate race test covers an answer at that moment. It uses random timing and is not exhaustive.

## Bound

- Model: two requests with two answers each, two URLs and two pages. `--wide` has three requests with one answer each.
- Test paths: every step for one request with two answers and for two requests with one answer each. States that allow the same steps from then on count as one.

Not covered: setting, replacing or removing the hook while a request is open, an exception from the call of the hook itself, the engine code around the class, and the behavior of the real WebView. A page changes in the model when `onPageStarted` reports it, and two documents with the same history index and URL are one page.

iOS has no model. Its decisions stay on the main thread in one dictionary, so a model would only repeat the code. `test_everyShortSequenceCallsEachHandlerOnce` runs every short order of calls on the real class instead.

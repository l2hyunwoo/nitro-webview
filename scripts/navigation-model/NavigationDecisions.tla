---- MODULE NavigationDecisions ----
\* NitroWebViewNavigationDecisions.kt and its callers in WebViewEngine.kt, while a navigation hook is set.
\* One action per step that the other thread can interrupt. README.md maps each action to the code.
EXTENDS Naturals, Sequences
CONSTANTS MaxRequests, \* navigations that ask the hook
          MaxAnswers,  \* calls of resolve per request
          OtherResult, \* "allow" or "deny": what a handler means that gives no boolean, throws or rejects
          Broken       \* "none" or a named defect
Requests == 1..MaxRequests
Urls == {"a", "b"}
Pages == {"p", "q"}

VARIABLES
  \* The committed page, and the main thread: "idle", "wait" (in Answer.await) or "return" (after it).
  page, main, current,
  \* NitroWebViewNavigationDecisions.held and Held.approved. 0 is null.
  held, approved,
  \* Each request, in the order the hook was asked.
  count, url, at, mainFrame,
  \* Answer.value, finished and waiting. posting is TRUE after resolve leaves its lock and before it calls runOnMain.
  value, finished, waiting, posting,
  \* Late answers in the main thread's queue.
  queue,
  \* What WebView was told: "none", "allow" or "block".
  result,
  \* Only for the properties: calls of resolve, the first answer by the documented rule, whether something
  \* replaced the request, calls of reopen, and the URLs that used its approval.
  answers, first, replaced, reopened, used
code == <<page, main, current, held, approved, count, url, at, mainFrame, value, finished, waiting, posting, queue, result>>
vars == <<code, answers, first, replaced, reopened, used>>

\* How the JavaScript handler ends, and what that means.
Outcomes == {"allow", "deny", "other"}
Rule(outcome) == IF outcome = "other" THEN OtherResult ELSE outcome
CodeRule(outcome) == IF Broken = "other-result-flipped" /\ outcome = "other"
                     THEN IF OtherResult = "allow" THEN "deny" ELSE "allow"
                     ELSE Rule(outcome)
All(v) == [r \in Requests |-> v]
Asked(r) == r <= count
ReplaceAll == replaced' = [r \in Requests |-> replaced[r] \/ Asked(r)]

Init == /\ page = "p" /\ main = "idle" /\ current = 0 /\ held = 0 /\ approved = FALSE
        /\ count = 0 /\ url = All("a") /\ at = All("p") /\ mainFrame = All(TRUE)
        /\ value = All("none") /\ finished = All(FALSE) /\ waiting = All(TRUE) /\ posting = All(FALSE)
        /\ queue = <<>> /\ result = All("none")
        /\ answers = All(0) /\ first = All("none") /\ replaced = All(FALSE) /\ reopened = All(0) /\ used = All(<<>>)

\* ---- main thread ----
Matches(u) == /\ held # 0
              /\ approved \/ Broken = "approval-without-answer"
              /\ url[held] = u \/ Broken = "approval-for-any-url"
\* decide() returns TRUE at once for the approved navigation.
UseApproval(u) ==
  /\ main = "idle" /\ Matches(u)
  /\ used' = [used EXCEPT ![held] = Append(@, u)]
  /\ IF Broken = "approval-kept" THEN UNCHANGED <<held, approved, replaced>>
     ELSE held' = 0 /\ approved' = FALSE /\ ReplaceAll
  /\ UNCHANGED <<page, main, current, count, url, at, mainFrame, value, finished, waiting, posting, queue, result, answers, first, reopened>>
\* decide() asks the hook. The first URL is "a" because the names are interchangeable.
Ask(u, isMain) ==
  /\ main = "idle" /\ count < MaxRequests /\ (count = 0 => u = "a")
  /\ ~(isMain /\ Matches(u))
  /\ LET r == count + 1 IN
     /\ count' = r /\ current' = r /\ main' = "wait"
     /\ url' = [url EXCEPT ![r] = u] /\ at' = [at EXCEPT ![r] = page] /\ mainFrame' = [mainFrame EXCEPT ![r] = isMain]
  /\ IF isMain
     THEN /\ ReplaceAll
          /\ IF Broken = "newer-navigation-keeps-held" THEN UNCHANGED <<held, approved>> ELSE held' = 0 /\ approved' = FALSE
     ELSE UNCHANGED <<held, approved, replaced>>
  /\ UNCHANGED <<page, value, finished, waiting, posting, queue, result, answers, first, reopened, used>>
\* The last critical section of await(): it reads the value and stops waiting in one step.
EndWait(answer, wait) ==
  /\ result' = [result EXCEPT ![current] = answer]
  /\ waiting' = [waiting EXCEPT ![current] = wait]
  /\ main' = IF value[current] = "none" /\ answer = "block" THEN "return" ELSE "idle"
  /\ UNCHANGED <<page, current, held, approved, count, url, at, mainFrame, value, finished, posting, queue, answers, first, replaced, reopened, used>>
WaitAnswered == main = "wait" /\ value[current] # "none"
                /\ EndWait(IF value[current] = "allow" THEN "allow" ELSE "block", FALSE)
WaitFinished == main = "wait" /\ value[current] = "none" /\ finished[current]
                /\ EndWait("block", Broken \in {"late-answer-dropped", "wait-ends-in-two-steps"})
WaitTimedOut == main = "wait" /\ value[current] = "none" /\ ~finished[current]
                /\ EndWait(IF Broken = "timeout-allows" THEN "allow" ELSE "block", Broken \in {"late-answer-dropped", "wait-ends-in-two-steps"})
\* decide() after await() returned null.
Hold ==
  /\ main = "return" /\ main' = "idle"
  /\ IF mainFrame[current] \/ Broken = "subframe-held"
     THEN held' = current /\ approved' = FALSE ELSE UNCHANGED <<held, approved>>
  /\ waiting' = IF Broken = "wait-ends-in-two-steps" THEN [waiting EXCEPT ![current] = FALSE] ELSE waiting
  /\ UNCHANGED <<page, current, count, url, at, mainFrame, value, finished, posting, queue, result, answers, first, replaced, reopened, used>>
\* The action that a late answer gave to runOnMain. The engine opens the URL from the page (location.href),
\* which comes back as UseApproval, or with loadUrl, which cancels first and does not come back.
Late(r, byApp) ==
  IF held = r \/ (Broken = "late-answer-for-any-request" /\ held # 0)
  THEN IF value[r] = "allow" \/ Broken = "late-deny-opens"
       THEN /\ reopened' = [reopened EXCEPT ![r] = @ + 1]
            /\ IF byApp THEN held' = 0 /\ approved' = FALSE /\ ReplaceAll
               ELSE approved' = (held = r) /\ UNCHANGED <<held, replaced>>
       ELSE held' = 0 /\ approved' = FALSE /\ UNCHANGED <<reopened, replaced>>
  ELSE UNCHANGED <<held, approved, reopened, replaced>>
RunLate(byApp) ==
  /\ main = "idle" /\ queue # <<>> /\ queue' = Tail(queue) /\ Late(Head(queue), byApp)
  /\ UNCHANGED <<page, main, current, count, url, at, mainFrame, value, finished, waiting, posting, result, answers, first, used>>
\* goBack, goForward, reload, stopLoading, a source change and destroy.
Cancel ==
  /\ main = "idle" /\ ReplaceAll
  /\ IF Broken = "cancel-ignored" THEN UNCHANGED <<held, approved>> ELSE held' = 0 /\ approved' = FALSE
  /\ UNCHANGED <<page, main, current, count, url, at, mainFrame, value, finished, waiting, posting, queue, result, answers, first, reopened, used>>
\* A history snapshot can change before WebView delivers the callback.
Commit(p) ==
  /\ main = "idle" /\ page # p /\ page' = p
  /\ IF Broken = "commit-cancels-early" THEN held' = 0 /\ approved' = FALSE ELSE UNCHANGED <<held, approved>>
  /\ UNCHANGED <<main, current, count, url, at, mainFrame, value, finished, waiting, posting, queue, result, answers, first, replaced, reopened, used>>
PageStarted ==
  /\ main = "idle" /\ UNCHANGED page
  /\ IF held # 0 /\ at[held] # page THEN ReplaceAll ELSE UNCHANGED replaced
  /\ IF /\ held # 0
        /\ \/ at[held] # page /\ Broken # "new-page-ignored"
           \/ Broken = "same-page-cancels"
     THEN held' = 0 /\ approved' = FALSE ELSE UNCHANGED <<held, approved>>
  /\ UNCHANGED <<main, current, count, url, at, mainFrame, value, finished, waiting, posting, queue, result, answers, first, reopened, used>>

\* ---- JavaScript thread, or any other thread ----
\* resolve() up to the end of its lock.
Answer(r, outcome) ==
  /\ Asked(r) /\ answers[r] < MaxAnswers
  /\ answers' = [answers EXCEPT ![r] = @ + 1]
  /\ first' = [first EXCEPT ![r] = IF @ = "none" THEN Rule(outcome) ELSE @]
  /\ IF value[r] = "none" \/ Broken = "last-answer-wins"
     THEN /\ value' = [value EXCEPT ![r] = CodeRule(outcome)]
          /\ posting' = [posting EXCEPT ![r] = ~waiting[r]]
     ELSE UNCHANGED <<value, posting>>
  /\ UNCHANGED <<page, main, current, held, approved, count, url, at, mainFrame, finished, waiting, queue, result, replaced, reopened, used>>
\* resolve() calls runOnMain after its lock.
Post(r) ==
  /\ posting[r] /\ posting' = [posting EXCEPT ![r] = FALSE]
  /\ IF Broken = "late-answer-skips-main-queue"
     THEN Late(r, FALSE) /\ UNCHANGED queue
     ELSE queue' = Append(queue, r) /\ UNCHANGED <<held, approved, reopened, replaced>>
  /\ UNCHANGED <<page, main, current, count, url, at, mainFrame, value, finished, waiting, result, answers, first, used>>
Finish(r) ==
  /\ Asked(r) /\ ~finished[r] /\ finished' = [finished EXCEPT ![r] = TRUE]
  /\ UNCHANGED <<page, main, current, held, approved, count, url, at, mainFrame, value, waiting, posting, queue, result, answers, first, replaced, reopened, used>>

EndOfWait == WaitAnswered \/ WaitFinished \/ WaitTimedOut
Next ==
  \/ \E u \in Urls: UseApproval(u) \/ Ask(u, TRUE) \/ Ask(u, FALSE)
  \/ WaitAnswered \/ WaitFinished \/ WaitTimedOut \/ Hold
  \/ RunLate(FALSE) \/ RunLate(TRUE) \/ Cancel
  \/ \E p \in Pages: Commit(p)
  \/ PageStarted
  \/ \E r \in Requests: (\E o \in Outcomes: Answer(r, o)) \/ Post(r) \/ Finish(r)
\* The main thread keeps running and a thread that started to answer finishes the call. Nothing makes the hook answer.
Fairness == /\ WF_vars(EndOfWait) /\ WF_vars(Hold) /\ WF_vars(RunLate(FALSE) \/ RunLate(TRUE))
            /\ \A r \in Requests: WF_vars(Post(r))
Spec == Init /\ [][Next]_vars /\ Fairness

\* ---- safety ----
\* The decision returns allow or requests a reopen only if the hook allowed that request, or a late allow of the same URL.
LoadsNeedAnAllow ==
  \A r \in Requests: /\ result[r] = "allow" \/ reopened[r] > 0 => first[r] = "allow"
                     /\ used[r] # <<>> => reopened[r] > 0
                     /\ \A i \in 1..Len(used[r]): used[r][i] = url[r]
\* An allow takes effect once: at once, or by opening the URL again, and the reopened URL passes once.
AllowIsUsedOnce ==
  \A r \in Requests: /\ reopened[r] + (IF result[r] = "allow" THEN 1 ELSE 0) <= 1
                     /\ Len(used[r]) <= 1
FirstAnswerCounts == \A r \in Requests: value[r] = first[r]
SubframesNeverReopen == \A r \in Requests: reopened[r] > 0 => mainFrame[r]
\* The hook is not asked again for the URL that it allowed late.
ReopenedNavigationPasses ==
  \A r \in Requests: (reopened[r] > 0 /\ ~replaced[r]) => (held = r /\ approved)
\* After cancel, a newer navigation or a new page, an answer changes nothing.
ReplacedRequestHasNoEffect ==
  [][\A r \in Requests: replaced[r] => reopened'[r] = reopened[r] /\ used'[r] = used[r]]_vars
\* ---- liveness ----
\* An allowed main-frame request gets an immediate allow or a reopen callback, unless something replaces it.
AllowedNavigationOpens ==
  \A r \in Requests: (first[r] = "allow" /\ mainFrame[r]) ~> (result[r] = "allow" \/ reopened[r] > 0 \/ replaced[r])
====

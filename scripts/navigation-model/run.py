#!/usr/bin/env python3
"""Check who decides a navigation on Android: a TLA+ model, and its paths on the real NitroWebViewNavigationDecisions.kt."""
import argparse, hashlib, json, os, re, shutil, subprocess, sys, tempfile
from collections import deque
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
JAVA_DIR = 'java/io/github/l2hyunwoo/nitro/webview'
SOURCE = ROOT / f'packages/core/android/src/main/{JAVA_DIR}/NitroWebViewNavigationDecisions.kt'
TESTS = ROOT / 'packages/react-native/android/src/test'
LOCK_STEPS = HERE / 'LockSteps.kt'
REPLAY = TESTS / JAVA_DIR / 'NavigationDecisionsReplay.kt'
PATHS = TESTS / 'resources/navigation-decisions-paths.txt'
SHA256 = '936a262061c914694dfd669a543be24573c45d5aa0ff20a8b96b23d01e050e88'

# What a handler means that gives no boolean, throws or rejects: "allow" or "deny".
# It must match shouldStartLoadBridge.ts and Answer.resolve. After a change, run with --write.
OTHER_RESULT = 'deny'

SAFETY = 'INVARIANTS LoadsNeedAnAllow AllowIsUsedOnce FirstAnswerCounts SubframesNeverReopen ReopenedNavigationPasses\nPROPERTY ReplacedRequestHasNoEffect\n'
LIVENESS = 'PROPERTY AllowedNavigationOpens\n'
# (requests, answers per request) of the graphs that become test paths.
GRAPHS = [(1, 2), (2, 1)]
MODEL_DEFECTS = [
    'approval-without-answer', 'approval-for-any-url', 'approval-kept', 'newer-navigation-keeps-held',
    'late-answer-dropped', 'wait-ends-in-two-steps', 'timeout-allows', 'subframe-held',
    'late-answer-for-any-request', 'late-deny-opens', 'cancel-ignored', 'new-page-ignored', 'commit-cancels-early',
    'same-page-cancels', 'last-answer-wins', 'late-answer-skips-main-queue', 'other-result-flipped',
]
# name: (text in NitroWebViewNavigationDecisions.kt, replacement)
CODE_DEFECTS = {
    'approval-without-answer': ('previous.approved && ', ''),
    'approval-for-any-url': (' && previous.url == url', ''),
    'approval-kept': ('previous.url == url) return true', 'previous.url == url) return true.also { held = previous }'),
    'newer-navigation-keeps-held': ('      held = null\n      if (previous', '      if (previous'),
    'late-answer-dropped': ('        waiting = false\n        return value', '        return value.also { if (it != null) waiting = false }'),
    'wait-ends-in-two-steps': ('        waiting = false\n        return value\n      }',
                               '      }\n      val answer = synchronized(lock) { value }\n      synchronized(lock) { waiting = false }\n      return answer'),
    'timeout-allows': ('        waiting = false\n        return value', '        waiting = false\n        return value ?: if (finished) null else true'),
    'subframe-held': ('if (isMainFrame) held = current', 'held = current'),
    'late-answer-for-any-request': ('if (held === current) {', 'if (held != null) {'),
    'late-deny-opens': ('            if (allow) {', '            if (allow || true) {'),
    'cancel-ignored': ('  fun cancel() {\n    held = null', '  fun cancel() {'),
    'new-page-ignored': ('if (current.page != committedPage()) cancel()', 'committedPage()'),
    'same-page-cancels': ('if (current.page != committedPage()) cancel()', 'cancel()'),
    'last-answer-wins': ('        if (value != null) return\n', ''),
    'late-answer-skips-main-queue': ('        runOnMain {', '        run {'),
    'other-result-flipped': ('allow ?: true', 'allow ?: false') if OTHER_RESULT == 'allow' else ('allow ?: false', 'allow ?: true'),
    'answer-does-not-wake': ('        value = answer\n        lock.notifyAll()', '        value = answer'),
    'first-answer-checked-before-lock': ('      synchronized(lock) {\n        if (value != null) return\n', '      if (value != null) return\n      synchronized(lock) {\n'),
    'held-read-by-answering-thread': ('        runOnMain {\n          if (held === current) {', '        val mine = held === current\n        runOnMain {\n          if (mine) {'),
    'held-also-read-by-answering-thread': ('        runOnMain {\n          if (held === current) {', '        val mine = held === current\n        runOnMain {\n          if (mine && held === current) {'),
    'throwing-hook-allows': ('      answer.resolve(false)', '      answer.resolve(true)'),
    'finish-does-not-wake': ('        finished = true\n        lock.notifyAll()', '        finished = true'),
}


class ToolError(Exception):
    pass


def config(requests, answers, checks, broken='none'):
    return (f'SPECIFICATION Spec\nCONSTANTS\n  MaxRequests = {requests}\n  MaxAnswers = {answers}\n'
            f'  OtherResult = "{OTHER_RESULT}"\n  Broken = "{broken}"\n{checks}')


def tlc(out, jar, name, cfg, *options, workers=4):
    # TLC unpacks its standard modules into the temp directory, so runs must not share it.
    work = out / name
    (work / 'tmp').mkdir(parents=True)
    shutil.copy(HERE / 'NavigationDecisions.tla', work)
    (work / 'NavigationDecisions.cfg').write_text(cfg)
    run = subprocess.run([os.environ.get('JAVA', 'java'), '-Xmx4g', f'-Djava.io.tmpdir={work / "tmp"}', '-XX:+UseParallelGC', '-cp', str(jar),
                          'tlc2.TLC', '-deadlock', '-workers', str(workers), '-metadir', str(work / 'states'), *options, 'NavigationDecisions.tla'],
                         cwd=work, capture_output=True, text=True)
    log = run.stdout + run.stderr
    (work / 'tlc.log').write_text(log)
    if run.returncode not in (0, 12, 13):
        raise ToolError(f'TLC failed on {name}, see {work / "tlc.log"}')
    return run.returncode, log


def model(out, jar, name, cfg):
    code, log = tlc(out, jar, name, cfg)
    if code == 0:
        return True, f'HOLDS  model {name} ({re.findall(r"([0-9,]+) distinct states found", log)[-1]} states)'
    broken = re.search(r'(?:Invariant|Action property) (\w+) is violated', log)
    lines = [f'BREAKS model {name}: {broken[1] if broken else "AllowedNavigationOpens"}']
    lines += [f'    {int(n) - 1}. {action}' for n, action in re.findall(r'^State (\d+): <(\w+)', log, re.M) if action != 'Initial']
    return False, '\n'.join(lines)


# ---- test paths ----
def parse_state(label):
    text = label.replace('\\\\', '\\').replace('\\"', '"')
    state = {}
    for line in text.split('\\n'):
        name, value = line.removeprefix('/\\ ').split(' = ', 1)
        for old, new in (('<<', '['), ('>>', ']'), ('TRUE', 'true'), ('FALSE', 'false')):
            value = value.replace(old, new)
        state[name] = json.loads(value)
    return state


def step(action, a, b):
    """The step with its arguments, which TLC does not print."""
    changed = lambda name: next(i for i in range(a['count']) if a[name][i] != b[name][i])
    if action == 'Ask':
        r = b['count'] - 1
        return f'ask:{r + 1}:{b["url"][r]}:{"main" if b["mainFrame"][r] else "sub"}'
    if action == 'UseApproval':
        return f'approved:{a["url"][a["held"] - 1]}'
    if action == 'PageStarted':
        return 'started'
    if action == 'Commit':
        return f'commit:{b["page"]}'
    if action == 'Answer':
        r = changed('answers')
        return f'answer:{r + 1}:{b["value"][r] if a["value"][r] == "none" else "again"}'
    if action == 'Post':
        return f'post:{changed("posting") + 1}'
    if action == 'Finish':
        return f'finish:{changed("finished") + 1}'
    if action == 'WaitAnswered':
        return f'answered:{b["result"][a["current"] - 1]}'
    if action == 'RunLate':  # Without a reopen, both kinds lead to the same state.
        return 'late:app' if a['reopened'] != b['reopened'] and b['held'] == 0 else 'late:page'
    return {'WaitFinished': 'finished', 'WaitTimedOut': 'timeout', 'Hold': 'return', 'Cancel': 'cancel'}[action]


def observed(state):
    """What the replay can compare after a step: held/late calls before the queue/queue/reopened."""
    # decide() cannot stop between the end of the wait and `held = current`.
    held = '-' if state['main'] == 'return' else f'{state["held"] or 0}{"+" if state["approved"] else ""}'
    return f'{held}/{sum(state["posting"])}/{len(state["queue"])}/{"".join(map(str, state["reopened"]))}'


def graph(dot):
    states, edges, initial = {}, [], None
    for line in dot.read_text().splitlines():
        if edge := re.match(r'(-?\d+) -> (-?\d+) \[label="(\w+)"', line):
            edges.append(edge.groups())
        elif node := re.match(r'(-?\d+) \[label="(.*)"(,style = filled)?\];?$', line):
            states[node[1]] = parse_state(node[2])
            initial = initial or (node[1] if node[3] else None)
    moves = {key: {} for key in states}
    for a, b, action in edges:
        name = step(action, states[a], states[b])
        if moves[a].setdefault(name, b) != b:
            raise ToolError(f'two results for {name}: step() must tell them apart')
    return states, moves, initial


def merged(states, moves, initial):
    """Merges states that allow the same steps with the same observations from then on."""
    ids = {}
    group = {key: ids.setdefault((state['main'], observed(state)), len(ids)) for key, state in states.items()}
    size = 0
    while len(ids) != size:
        size, ids = len(ids), {}
        group = {key: ids.setdefault((group[key], frozenset((name, group[b]) for name, b in moves[key].items())), len(ids)) for key in states}
    sample = {}
    for key in states:
        sample.setdefault(group[key], key)
    # Number the groups by the order of their steps, so that the result does not depend on the order of TLC's output.
    order, queue = {group[initial]: 0}, deque([group[initial]])
    result = {}
    while queue:
        g = queue.popleft()
        for name, b in sorted(moves[sample[g]].items()):
            if group[b] not in order:
                order[group[b]] = len(order)
                queue.append(group[b])
            result.setdefault(order[g], []).append((f'{name}/{observed(states[b])}', order[group[b]]))
    return result


def cover(moves):
    """Paths from the initial state that take every step of the merged graph."""
    missing = {(a, name) for a, steps in moves.items() for name, _ in steps}
    total, paths = len(missing), []
    while missing:
        path, at = [], 0
        while True:
            # Take the nearest missing step. Stop a path instead of walking far to the next one.
            back, queue, found = {at: None}, deque([at]), None
            while queue and not found:
                node = queue.popleft()
                for name, b in moves.get(node, []):
                    if (node, name) in missing:
                        found = (node, name, b)
                        break
                    if b not in back:
                        back[b] = (node, name)
                        queue.append(b)
            if not found:
                break
            walk, node = [], found[0]
            while back[node]:
                node, name = back[node]
                walk.append((node, name))
            if path and len(walk) > 3:
                break
            for taken in [*reversed(walk), found[:2]]:
                missing.discard(taken)
                path.append(taken[1])
            at = found[2]
        paths.append(path)
    return total, paths


def spell_answers(paths):
    """Writes the arguments of resolve. A result that is not a boolean stands for every second answer with its
    meaning, and a second answer is the opposite of the first."""
    others = 0
    for path in paths:
        first, spelled = {}, []
        for name in path:
            if answer := re.match(r'answer:(\d+):(\w+)', name):
                request, meaning = answer.groups()
                if meaning == 'again':
                    value = 'false' if first[request] == 'allow' else 'true'
                else:
                    first[request] = meaning
                    value = 'true' if meaning == 'allow' else 'false'
                    others += meaning == OTHER_RESULT
                    if meaning == OTHER_RESULT and others % 2 == 0:
                        value = 'null'
                name = f'answer:{request}:{value}{name[answer.end():]}'
            spelled.append(name)
        yield spelled


def shorten(path):
    """Leaves out an observation that equals the one before it."""
    before = None
    for name in path:
        action, now = name.split('/', 1)
        yield action if now == before else name
        before = now


def test_paths(out, jar):
    lines = ['# Generated by scripts/navigation-model/run.py --write from NavigationDecisions.tla. Do not edit.',
             '# One path per line. Step: action/held (+ approved)/late calls before the queue/queue/reopened per request.',
             '# A step without values changes none of them. "-" is not checked.']
    steps = 0
    for requests, answers in GRAPHS:
        name = f'paths-{requests}-{answers}'
        tlc(out, jar, name, config(requests, answers, ''), '-dump', 'dot,actionlabels', 'graph.dot', workers=1)
        total, paths = cover(merged(*graph(out / name / 'graph.dot')))
        steps += total
        lines += (' '.join(shorten(path)) for path in spell_answers(paths))
    return steps, '\n'.join(lines) + '\n'


# ---- the real class without Gradle ----
def replay(out, name, source):
    work = out / f'code-{name}'
    work.mkdir()
    (work / 'NitroWebViewNavigationDecisions.kt').write_text(source)
    shutil.copy(REPLAY, work)
    shutil.copy(LOCK_STEPS, work)
    (work / 'Main.kt').write_text('package io.github.l2hyunwoo.nitro.webview\n\nfun main(args: Array<String>) {\n'
                                  '  val lines = java.io.File(args[0]).readLines()\n'
                                  '  println(NavigationDecisionsReplay.replayAll(lines, stopAtLocks = true) ?: NavigationDecisionsReplay.replayAll(lines) ?: NavigationDecisionsReplay.throwingHook() ?: "OK")\n'
                                  '  kotlin.system.exitProcess(0)\n}\n')
    build = subprocess.run([os.environ.get('KOTLINC', 'kotlinc'), '-nowarn', *map(str, sorted(work.glob('*.kt'))), '-include-runtime', '-d', str(work / 'replay.jar')],
                           capture_output=True, text=True)
    if build.returncode:
        raise ToolError(f'code {name} does not compile:\n{build.stderr}')
    run = subprocess.run([os.environ.get('JAVA', 'java'), '-cp', str(work / 'replay.jar'), 'io.github.l2hyunwoo.nitro.webview.MainKt', str(PATHS)],
                         capture_output=True, text=True, timeout=600)
    if run.returncode:
        raise ToolError(f'code {name}: {run.stderr}')
    result = run.stdout.strip()
    return result == 'OK', f'HOLDS  code {name}' if result == 'OK' else f'BREAKS code {name}: {result}'


def self_test(out, jar, source):
    for name in MODEL_DEFECTS:
        yield model(out, jar, name, config(2, 2, SAFETY + LIVENESS, name))
    ok, text = replay(out, 'unchanged', source)
    if not ok:
        raise ToolError(f'the unchanged code must pass first\n{text}')
    print(text, flush=True)
    for name, (old, new) in CODE_DEFECTS.items():
        if source.count(old) != 1:
            raise ToolError(f'{SOURCE.name} changed: update the defect {name}')
        yield replay(out, name, source.replace(old, new))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    group = parser.add_mutually_exclusive_group()
    group.add_argument('--write', action='store_true', help='write the test paths instead of comparing them')
    group.add_argument('--self-test', action='store_true', help='inject known defects into the model and the code; every one must be found (needs kotlinc)')
    group.add_argument('--wide', action='store_true', help='check safety with three requests (slow)')
    args = parser.parse_args()
    jar = Path(os.environ.get('TLA2TOOLS', '~/.cache/tlaplus/tla2tools-1.7.4.jar')).expanduser().resolve()
    if not jar.is_file() or hashlib.sha256(jar.read_bytes()).hexdigest() != SHA256:
        raise ToolError('Put the TLC 1.7.4 jar at ~/.cache/tlaplus/tla2tools-1.7.4.jar or set TLA2TOOLS. README.md has the URL.')
    out = Path(tempfile.mkdtemp(prefix='navigation-model-'))
    print(f'Results: {out}', flush=True)
    if args.self_test:
        missed = 0
        for holds, text in self_test(out, jar, SOURCE.read_text()):
            print(text, flush=True)
            missed += holds
        print(f'{missed} injected defects were missed.' if missed else 'Every injected defect was found.')
        return 1 if missed else 0
    if args.wide:
        holds, text = model(out, jar, 'three-requests', config(3, 1, SAFETY))
        print(text)
        return 0 if holds else 1
    holds, text = model(out, jar, 'two-requests', config(2, 2, SAFETY + LIVENESS))
    print(text, flush=True)
    steps, paths = test_paths(out, jar)
    if args.write:
        PATHS.parent.mkdir(exist_ok=True)
        PATHS.write_text(paths)
    same = PATHS.is_file() and PATHS.read_text() == paths
    print(f'{"SAME  " if same else "STALE "} {PATHS.relative_to(ROOT)} ({steps} steps)')
    if not same:
        print('The model changed. Run this script with --write, then run the Android unit tests.')
    return 0 if holds and same else 1


if __name__ == '__main__':
    try:
        sys.exit(main())
    except (OSError, ToolError, subprocess.TimeoutExpired) as error:
        print(f'TOOL ERROR {error}', file=sys.stderr)
        sys.exit(2)

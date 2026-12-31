import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import {
  chmodSync,
  cpSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
  mkdirSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { parse } from "yaml";

const RN = "@nitro-webview/react-native";
const UI = "@nitro-webview/nitro-ui";
const docs = [
  "packages/react-native/README.md",
  "packages/nitro-ui/README.md",
  "website/content/start/installation.md",
  "website/content/ko/start/installation.md",
  "website/content/reference/platforms.md",
  "website/content/ko/reference/platforms.md",
  "website/content/index.md",
  "website/content/ko/index.md",
];
const root = fileURLToPath(new URL("../../", import.meta.url));
const release = parse(
  readFileSync(join(root, ".github/workflows/publish-next.yml"), "utf8"),
);
const publishSteps = release.jobs.publish.steps;
const check = publishSteps.find((step) => step.id === "version");
const notes = publishSteps.find((step) => step.id === "release_notes");

function writeJson(path, value) {
  writeFileSync(path, JSON.stringify(value, null, 2) + "\n");
}

function fixture(t, version = "1.0.0-next.0") {
  const cwd = mkdtempSync(join(tmpdir(), "nitro-changesets-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  // Fake `npm view <pkg>@<version> <field>` backed by FAKE_NPM="<pkg>@<version>=<gitHead> ...".
  const bin = join(cwd, ".bin");
  mkdirSync(bin);
  writeFileSync(
    join(bin, "npm"),
    [
      "#!/bin/sh",
      "for e in $FAKE_NPM; do",
      '  case "$e" in "$2="*) if [ "$3" = gitHead ]; then echo "${e#*=}"; else echo "${2##*@}"; fi; exit 0;; esac',
      "done",
      "exit 1",
      "",
    ].join("\n"),
  );
  chmodSync(join(bin, "npm"), 0o755);
  const env = {
    ...process.env,
    CI: "true",
    FAKE_NPM: "",
    DRY_RUN: "false",
    RN_PACKAGE: RN,
    NITRO_UI_PACKAGE: UI,
    PATH: `${bin}:${process.env.PATH}`,
    GITHUB_OUTPUT: join(cwd, "output"),
  };
  const run = (command, args) =>
    execFileSync(command, args, { cwd, env, encoding: "utf8" });
  mkdirSync(join(cwd, ".changeset"));
  for (const file of ["config.json", "pre.json"]) {
    writeFileSync(
      join(cwd, ".changeset", file),
      readFileSync(join(root, ".changeset", file)),
    );
  }
  for (const file of [
    ...docs,
    "scripts/sync-nitro-ui-version.mjs",
    "scripts/doc-versions.mjs",
  ]) {
    cpSync(join(root, file), join(cwd, file));
  }
  // The lower rows match the peer ranges in setVersion().
  mkdirSync(join(cwd, ".github/workflows"), { recursive: true });
  writeFileSync(
    join(cwd, ".github/workflows/ci.yml"),
    [
      ["react-native", "0.90.0"],
      ["nitro-ui", "0.4.0"],
    ]
      .map(
        ([name, host]) =>
          `          - package: ${name}\n            label: lower\n            host: ${host}\n`,
      )
      .join(""),
  );
  writeFileSync(
    join(cwd, ".yarnrc.yml"),
    `yarnPath: ${JSON.stringify(join(root, ".yarn/releases/yarn-4.15.0.cjs"))}\nnodeLinker: node-modules\n`,
  );
  writeFileSync(
    join(cwd, ".gitignore"),
    "node_modules/\n.yarn/\n.bin/\noutput\n",
  );
  const rootPackage = JSON.parse(readFileSync(join(root, "package.json")));
  writeJson(join(cwd, "package.json"), {
    name: "webview-test-monorepo",
    private: true,
    workspaces: rootPackage.workspaces,
    packageManager: "yarn@4.15.0",
    scripts: {
      "version-packages": rootPackage.scripts["version-packages"].replace(
        "changeset version",
        `node ${JSON.stringify(join(root, "node_modules/@changesets/cli/bin.js"))} version`,
      ),
    },
  });
  for (const dir of ["packages/react-native", "packages/nitro-ui", "example"]) {
    mkdirSync(join(cwd, dir), { recursive: true });
  }
  setVersion(cwd, version);
  writeJson(join(cwd, "example/package.json"), {
    name: "example",
    version: "0.0.1",
    private: true,
    dependencies: { [RN]: "workspace:*" },
  });
  // The new fixture needs a lockfile before CI's immutable installs can run.
  run("yarn", ["install", "--no-immutable"]);
  run("git", ["init", "-b", "next"]);
  run("git", ["config", "user.name", "Release test"]);
  run("git", ["config", "user.email", "release@example.com"]);
  const commit = () => {
    run("git", ["add", "."]);
    run("git", ["commit", "-m", "Test fixture"]);
  };
  commit();
  return { cwd, run, commit, env };
}

function setVersion(cwd, version, nitroUiVersion = version) {
  writeJson(join(cwd, "packages/react-native/package.json"), {
    name: RN,
    version,
    peerDependencies: {
      "nitro-core": "1.0.0-alpha.1",
      "react-native": ">=0.90.0",
      "react-native-nitro-modules": "1.0.0-alpha.1",
    },
  });
  writeJson(join(cwd, "packages/nitro-ui/package.json"), {
    name: UI,
    version: nitroUiVersion,
    dependencies: { "nitro-core": "1.0.0-alpha.1" },
    peerDependencies: {
      "nitro-ui-core": ">=0.4.0",
      "nitro-ui-renderer": ">=0.4.0",
    },
  });
}

const readVersion = (cwd, dir) =>
  JSON.parse(readFileSync(join(cwd, dir, "package.json"))).version;

test("pushes to next open the Version PR, publish once it is merged, and pull requests dry-run", () => {
  assert.deepEqual(release.on.push.branches, ["next"]);
  assert.deepEqual(release.on.pull_request.branches, ["next"]);
  assert.equal(release.on.workflow_dispatch, undefined);
  const { version, publish } = release.jobs;
  assert.equal(version.if, "github.event_name == 'push'");
  assert.equal(version.outputs.release, "${{ steps.release.outputs.needed }}");
  assert.equal(
    publish.env.DRY_RUN,
    "${{ github.event_name == 'pull_request' }}",
  );
  assert.equal(publish.permissions["id-token"], "write");
  const action = version.steps.find((step) =>
    step.uses?.startsWith("changesets/action@"),
  );
  assert.equal(action.with["version-script"], "yarn version-packages");
  assert.equal(action.with.publish, undefined);
  assert.equal(action.with["push-git-tags"], false);
  assert.equal(action.with["create-github-releases"], false);
});

test("a push publishes only after CI passed, and a pull request dry run does not wait", () => {
  const { publish, "require-ci": gate } = release.jobs;
  assert.deepEqual(publish.needs, ["version", "require-ci"]);
  assert.equal(gate.needs, "version");
  assert.equal(gate.if, "needs.version.outputs.release == 'true'");
  assert.deepEqual(gate.permissions, {
    actions: "read",
    checks: "read",
    contents: "read",
  });
  assert.equal(gate.steps.at(-1).run, "node scripts/require-ci.mjs");

  const starts = new Function(
    "github",
    "needs",
    "cancelled",
    `return ${publish.if.replaceAll("needs.require-ci", 'needs["require-ci"]')}`,
  );
  const publishes = (event_name, release, result, options = {}) =>
    starts(
      { event_name, ref: options.ref ?? "refs/heads/next" },
      { version: { outputs: { release } }, "require-ci": { result } },
      () => options.cancelled ?? false,
    );
  assert.equal(publishes("push", "true", "success"), true);
  for (const result of ["failure", "cancelled", "skipped"]) {
    assert.equal(publishes("push", "true", result), false, result);
  }
  assert.equal(publishes("push", "", "success"), false);
  assert.equal(publishes("push", "true", "success", { ref: "refs/heads/main" }), false);
  assert.equal(publishes("push", "true", "success", { cancelled: true }), false);
  assert.equal(
    publishes("pull_request", "", "skipped", { ref: "refs/pull/1/merge" }),
    true,
  );
});

test("both packages publish to the next dist-tag with provenance, and the Release is a prerelease", () => {
  const step = (name) => publishSteps.find((s) => s.name === name);
  for (const name of [
    "Publish the React Native package",
    "Publish the NitroUI package",
  ]) {
    assert.match(
      step(name).run,
      /npm publish --provenance --access public --tag next\n/,
    );
    assert.match(step(name).run, /npm pack --dry-run/);
  }
  assert.match(step("Update npm").run, /npm@11\.5\.1/);
  assert.match(step("Create Release").run, /gh release create .*--prerelease/);
  const specs = publishSteps.indexOf(
    step("Generate the NitroUI package specs"),
  );
  assert.match(publishSteps[specs].run, /bun run specs/);
  assert.ok(specs < publishSteps.indexOf(step("Publish the NitroUI package")));
  assert.match(step("Create tag").run, /gh api --method POST/);
  assert.equal(step("Create tag").env.GH_TOKEN, "${{ secrets.RELEASE_TAG_TOKEN }}");
  assert.equal(
    release.jobs.publish.environment,
    "${{ github.event_name == 'push' && 'npm' || '' }}",
  );
  assert.equal(
    JSON.stringify(release).includes("NODE_AUTH_TOKEN"),
    false,
    "trusted publishing uses OIDC, not a token",
  );
});

test("the Version PR bumps the prerelease and keeps the NitroUI package in sync", (t) => {
  const { cwd, run, env } = fixture(t);
  writeFileSync(
    join(cwd, ".changeset/fix.md"),
    `---\n"${RN}": patch\n---\n\nFix WebView callbacks.\n`,
  );
  run("yarn", ["version-packages"]);
  assert.equal(readVersion(cwd, "packages/react-native"), "1.0.0-next.1");
  assert.equal(readVersion(cwd, "packages/nitro-ui"), "1.0.0-next.1");
  assert.equal(readVersion(cwd, "example"), "0.0.1");
  assert.match(
    readFileSync(join(cwd, "packages/react-native/CHANGELOG.md"), "utf8"),
    /## 1\.0\.0-next\.1[\s\S]*Fix WebView callbacks/,
  );
  for (const [file, text] of [
    [docs[0], "React Native 0.90 or later"],
    [docs[1], "`nitro-core` `1.0.0-alpha.1`, `nitro-ui-core` `>=0.4.0`"],
    [docs[2], "the `1.0.0-next` versions"],
    [docs[5], "`>=0.90.0`"],
  ]) {
    assert.ok(readFileSync(join(cwd, file), "utf8").includes(text), file);
  }
  run("node", ["scripts/doc-versions.mjs"]);
  // The Version PR job re-runs an immutable install after versioning.
  execFileSync("yarn", ["install", "--immutable"], { cwd, env });
});

test("the documentation check rejects a stale value and a missing sentence", (t) => {
  const { cwd, run } = fixture(t);
  run("node", ["scripts/doc-versions.mjs", "--write"]);
  const path = join(cwd, docs[1]);
  const valid = readFileSync(path, "utf8");
  for (const [text, message] of [
    ["`nitro-ui-core` `>=0.1.0`", />=0\.1\.0 -> >=0\.4\.0/],
    ["NitroUI", /must contain/],
  ]) {
    writeFileSync(path, valid.replace("`nitro-ui-core` `>=0.4.0`", text));
    const result = spawnSync("node", ["scripts/doc-versions.mjs"], {
      cwd,
      encoding: "utf8",
    });
    assert.equal(result.status, 1);
    assert.match(result.stdout + result.stderr, message);
  }
});

test("the documentation check rejects a CI matrix without the oldest supported version", (t) => {
  const { cwd, run } = fixture(t);
  run("node", ["scripts/doc-versions.mjs", "--write"]);
  const path = join(cwd, ".github/workflows/ci.yml");
  const valid = readFileSync(path, "utf8");
  for (const minimum of ["0.90.0", "0.4.0"]) {
    writeFileSync(path, valid.replace(minimum, "0.99.0"));
    const result = spawnSync("node", ["scripts/doc-versions.mjs"], {
      cwd,
      encoding: "utf8",
    });
    assert.equal(result.status, 1);
    assert.ok(
      result.stderr.includes(`must have "host: ${minimum}"`),
      result.stderr,
    );
  }
});

test("a push publishes only when no changesets are pending and npm lacks either package", (t) => {
  const step = release.jobs.version.steps.find((s) => s.id === "release");
  assert.equal(step.if, "steps.changesets.outputs.has-changesets == 'false'");
  const { cwd, env } = fixture(t);
  const run = (npm) => {
    writeFileSync(env.GITHUB_OUTPUT, "");
    const result = spawnSync("bash", ["-c", step.run], {
      cwd,
      env: { ...env, FAKE_NPM: npm },
      encoding: "utf8",
    });
    assert.equal(result.status, 0, result.stdout + result.stderr);
    return readFileSync(env.GITHUB_OUTPUT, "utf8").trim();
  };
  assert.equal(run(""), "needed=true");
  assert.equal(run(`${RN}@1.0.0-next.0=0123abc`), "needed=true");
  assert.equal(
    run(`${RN}@1.0.0-next.0=0123abc ${UI}@1.0.0-next.0=0123abc`),
    "",
  );
});

function runCheck(cwd, env) {
  writeFileSync(env.GITHUB_OUTPUT, "");
  return spawnSync("bash", ["-c", check.run], { cwd, env, encoding: "utf8" });
}

function outputs(env) {
  return Object.fromEntries(
    readFileSync(env.GITHUB_OUTPUT, "utf8")
      .trim()
      .split("\n")
      .map((line) => line.split("=")),
  );
}

test("publish rejects a version already on npm from another commit", (t) => {
  const { cwd, env } = fixture(t);
  const result = runCheck(cwd, {
    ...env,
    FAKE_NPM: `${UI}@1.0.0-next.0=0123abc`,
  });
  assert.equal(result.status, 1, result.stdout);
  assert.match(result.stderr, /already on npm from 0123abc/);
});

test("a dry run tolerates a version already on npm", (t) => {
  const { cwd, env } = fixture(t);
  const result = runCheck(cwd, {
    ...env,
    DRY_RUN: "true",
    FAKE_NPM: `${RN}@1.0.0-next.0=`,
  });
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.match(result.stderr, /from an unknown commit/);
  assert.equal(outputs(env).rn_published, "true");
});

test("publish rejects mismatched package versions and stable versions", (t) => {
  const { cwd, env } = fixture(t);
  setVersion(cwd, "1.0.0-next.1", "1.0.0-next.0");
  let result = runCheck(cwd, env);
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stdout, /Run yarn version-packages/);
  setVersion(cwd, "1.0.0");
  result = runCheck(cwd, env);
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stdout, /not a prerelease version/);
});

test("publish rejects a tag on another commit or without both packages on npm", (t) => {
  const { cwd, run, commit, env } = fixture(t);
  run("git", ["tag", "v1.0.0-next.1"]);
  setVersion(cwd, "1.0.0-next.1");
  commit();
  let result = runCheck(cwd, env);
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stdout, /already exists on another commit/);
  run("git", ["tag", "-f", "v1.0.0-next.1"]);
  const head = run("git", ["rev-parse", "HEAD"]).trim();
  result = runCheck(cwd, { ...env, FAKE_NPM: `${RN}@1.0.0-next.1=${head}` });
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stdout, /npm does not have both packages/);
});

test("a dry run tolerates the released tag on an older commit", (t) => {
  const { cwd, run, commit, env } = fixture(t);
  run("git", ["tag", "v1.0.0-next.1"]);
  setVersion(cwd, "1.0.0-next.1");
  commit();
  const result = runCheck(cwd, {
    ...env,
    DRY_RUN: "true",
    FAKE_NPM: `${RN}@1.0.0-next.1=0123abc ${UI}@1.0.0-next.1=0123abc`,
  });
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.equal(outputs(env).tagged, "true");
});

test("publish resumes a partial release when npm's gitHead matches HEAD", (t) => {
  const { cwd, run, env } = fixture(t);
  const head = run("git", ["rev-parse", "HEAD"]).trim();
  const resumed = runCheck(cwd, {
    ...env,
    FAKE_NPM: `${RN}@1.0.0-next.0=${head}`,
  });
  assert.equal(resumed.status, 0, resumed.stdout + resumed.stderr);
  assert.deepEqual(outputs(env), {
    version: "1.0.0-next.0",
    rn_published: "true",
    nitro_ui_published: "false",
    tagged: "false",
  });
  run("git", ["tag", "v1.0.0-next.0"]);
  const both = `${RN}@1.0.0-next.0=${head} ${UI}@1.0.0-next.0=${head}`;
  const tagged = runCheck(cwd, { ...env, FAKE_NPM: both });
  assert.equal(tagged.status, 0, tagged.stdout + tagged.stderr);
  assert.equal(outputs(env).tagged, "true");
});

test("completed release steps are skipped on resume", () => {
  const step = (name) => publishSteps.find((s) => s.name === name);
  assert.equal(
    step("Publish the React Native package").if,
    "steps.version.outputs.rn_published != 'true'",
  );
  assert.equal(
    step("Publish the NitroUI package").if,
    "steps.version.outputs.nitro_ui_published != 'true'",
  );
  assert.equal(
    step("Create tag").if,
    "steps.version.outputs.tagged != 'true'",
  );
  assert.match(step("Create Release").run, /gh release view/);
});

test("release notes contain only the current version and install both packages", (t) => {
  const { cwd, run, commit, env } = fixture(t);
  run("git", ["tag", "v1.0.0-next.0"]);
  setVersion(cwd, "1.0.0-next.1");
  writeFileSync(
    join(cwd, "packages/react-native/CHANGELOG.md"),
    `# ${RN}\n\n## 1.0.0-next.1\n\n### Patch Changes\n\n- Fix WebView callbacks.\n\n## 1.0.0-next.0\n\nOld release notes.\n`,
  );
  commit();
  const generated = spawnSync(
    "bash",
    ["-c", notes.run.replaceAll("${{ github.repository }}", "owner/repo")],
    { cwd, encoding: "utf8", env: { ...env, VERSION: "1.0.0-next.1" } },
  );
  assert.equal(generated.status, 0, generated.stderr);
  const body = readFileSync(join(cwd, "release_notes.md"), "utf8");
  assert.match(body, /Fix WebView callbacks/);
  assert.doesNotMatch(body, /Old release notes/);
  assert.match(
    body,
    /npm install @nitro-webview\/react-native@1\.0\.0-next\.1 react-native-nitro-modules@1\.0\.0-alpha\.1 nitro-core@1\.0\.0-alpha\.1/,
  );
  assert.match(body, /bun add @nitro-webview\/nitro-ui@1\.0\.0-next\.1/);
  assert.match(body, /compare\/v1\.0\.0-next\.0\.\.\.v1\.0\.0-next\.1/);
});

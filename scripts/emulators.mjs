import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

// One entry point for local emulators and the security checks. Never deploys.
const testing = process.argv[2] === "test";
const args = [
  fileURLToPath(new URL("../node_modules/firebase-tools/lib/bin/firebase.js", import.meta.url)),
  testing ? "emulators:exec" : "emulators:start",
  "--config", testing ? "firebase/firebase.test.json" : "firebase/firebase.json",
  "--project", testing ? "demo-study-progress-rules-test" : "demo-study-progress",
  "--only", testing ? "firestore" : "auth,firestore",
];
if (testing) args.push("node --test --test-concurrency=1 tests/firestore.rules.test.mjs");
const child = spawn(process.execPath, args, {
  cwd: fileURLToPath(new URL("../", import.meta.url)),
  stdio: "inherit",
  env: {
    ...process.env,
    DEBUG: "",
    FIREBASE_CLI_DISABLE_UPDATE_CHECK: "true",
    FIREBASE_EMULATORS_PATH: fileURLToPath(new URL("../.local/firebase-emulators/", import.meta.url)),
  },
});
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => child.kill(signal));
child.on("exit", (code) => { process.exitCode = code ?? 1; });

const { spawnSync } = require("node:child_process");
const result = spawnSync(
  require("electron"),
  [
    "--no-warnings",
    "--test",
    require.resolve("./store.test.cjs"),
    require.resolve("./domain.test.cjs"),
    require.resolve("./structured-paper.test.cjs"),
  ],
  { stdio: "inherit", env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" } },
);
process.exit(result.status ?? 1);

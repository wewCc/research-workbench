const { spawn } = require("node:child_process");
const path = require("node:path");
const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;
const app = spawn(require("electron"), [path.resolve(__dirname, "..")], {
  env,
  stdio: "inherit",
});
app.on("error", (e) => {
  console.error(e.message);
  process.exitCode = 1;
});
app.on("exit", (code) => {
  process.exitCode = code ?? 1;
});

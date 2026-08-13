const { spawn } = require("node:child_process");
const readline = require("node:readline");

const isWindows = process.platform === "win32";

const codexExecutable = isWindows
  ? process.env.ComSpec || "C:\\Windows\\System32\\cmd.exe"
  : "codex";

const codexArguments = isWindows
  ? ["/d", "/s", "/c", "codex app-server --stdio"]
  : ["app-server", "--stdio"];

const codex = spawn(codexExecutable, codexArguments, {
  shell: false,
  windowsHide: true,
  stdio: ["pipe", "pipe", "pipe"],
});

const responses = {
  usage: null,
  rateLimits: null,
};

let stderrOutput = "";

function send(message) {
  codex.stdin.write(`${JSON.stringify(message)}\n`);
}

function stop(exitCode = 0) {
  clearTimeout(timeout);
  codex.stdin.end();
  codex.kill();
  process.exitCode = exitCode;
}

function showResults() {
  if (responses.usage === null || responses.rateLimits === null) {
    return;
  }

  console.log("\n=== CONSUMO DA CONTA ===");
  console.log(JSON.stringify(responses.usage, null, 2));

  console.log("\n=== LIMITES ATUAIS ===");
  console.log(JSON.stringify(responses.rateLimits, null, 2));

  stop();
}

const output = readline.createInterface({
  input: codex.stdout,
});

output.on("line", (line) => {
  let message;

  try {
    message = JSON.parse(line);
  } catch {
    return;
  }

  if (message.id === 1) {
    if (message.error) {
      console.error("Falha ao inicializar o App Server:", message.error);
      stop(1);
      return;
    }

    send({
      method: "initialized",
      params: {},
    });

    send({
      method: "account/usage/read",
      id: 2,
    });

    send({
      method: "account/rateLimits/read",
      id: 3,
    });

    return;
  }

  if (message.id === 2) {
    responses.usage = message.error
      ? { error: message.error }
      : message.result;

    showResults();
  }

  if (message.id === 3) {
    responses.rateLimits = message.error
      ? { error: message.error }
      : message.result;

    showResults();
  }
});

codex.stderr.on("data", (data) => {
  stderrOutput += data.toString();
});

codex.on("error", (error) => {
  console.error("Não foi possível iniciar o Codex:", error.message);
  stop(1);
});

codex.on("exit", (code) => {
  if (
    code !== 0 &&
    responses.usage === null &&
    responses.rateLimits === null
  ) {
    console.error("O App Server foi encerrado antes de responder.");

    if (stderrOutput.trim()) {
      console.error(stderrOutput.trim());
    }

    process.exitCode = 1;
  }
});

const timeout = setTimeout(() => {
  console.error("Tempo limite excedido ao consultar o Codex.");

  if (stderrOutput.trim()) {
    console.error(stderrOutput.trim());
  }

  stop(1);
}, 15000);

send({
  method: "initialize",
  id: 1,
  params: {
    clientInfo: {
      name: "monitor_tokens_probe",
      title: "Monitor Tokens Probe",
      version: "1.0.0",
    },
  },
});

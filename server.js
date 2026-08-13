"use strict";

const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const readline = require("node:readline");
const { spawn } = require("node:child_process");

const HOST = "127.0.0.1";
const PORT = 3210;
const PUBLIC_DIRECTORY = path.join(__dirname, "public");

const DAY_IN_MS = 24 * 60 * 60 * 1000;
const DASHBOARD_TIME_ZONE = "America/Sao_Paulo";

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
};

/*
|--------------------------------------------------------------------------
| Conexão com o Codex App Server
|--------------------------------------------------------------------------
*/

const isWindows = process.platform === "win32";

const codexExecutable = isWindows
  ? process.env.ComSpec || "C:\\Windows\\System32\\cmd.exe"
  : "codex";

const codexArguments = isWindows
  ? ["/d", "/s", "/c", "codex app-server --stdio"]
  : ["app-server", "--stdio"];

const codexProcess = spawn(codexExecutable, codexArguments, {
  shell: false,
  windowsHide: true,
  stdio: ["pipe", "pipe", "pipe"],
});

let nextRequestId = 1;
let shuttingDown = false;

const pendingRequests = new Map();

function sendCodexMessage(message) {
  if (!codexProcess.stdin.writable) {
    throw new Error("A conexão com o Codex não está disponível.");
  }

  codexProcess.stdin.write(`${JSON.stringify(message)}\n`);
}

function callCodex(method, params = {}) {
  return new Promise((resolve, reject) => {
    const id = nextRequestId;
    nextRequestId += 1;

    const timeout = setTimeout(() => {
      pendingRequests.delete(id);

      reject(
        new Error(`O Codex demorou demais para responder ao método ${method}.`)
      );
    }, 15000);

    pendingRequests.set(id, {
      resolve,
      reject,
      timeout,
    });

    try {
      sendCodexMessage({
        method,
        id,
        params,
      });
    } catch (error) {
      clearTimeout(timeout);
      pendingRequests.delete(id);
      reject(error);
    }
  });
}

function sendCodexNotification(method, params = {}) {
  sendCodexMessage({
    method,
    params,
  });
}

function rejectPendingRequests(error) {
  for (const pendingRequest of pendingRequests.values()) {
    clearTimeout(pendingRequest.timeout);
    pendingRequest.reject(error);
  }

  pendingRequests.clear();
}

const codexOutput = readline.createInterface({
  input: codexProcess.stdout,
});

codexOutput.on("line", (line) => {
  const trimmedLine = line.trim();

  if (!trimmedLine) {
    return;
  }

  let message;

  try {
    message = JSON.parse(trimmedLine);
  } catch {
    console.error("O Codex enviou uma mensagem inválida:", trimmedLine);
    return;
  }

  if (message.id === undefined || message.id === null) {
    return;
  }

  const pendingRequest = pendingRequests.get(message.id);

  if (!pendingRequest) {
    return;
  }

  clearTimeout(pendingRequest.timeout);
  pendingRequests.delete(message.id);

  if (message.error) {
    pendingRequest.reject(
      new Error(
        message.error.message ||
          `Erro do Codex: ${JSON.stringify(message.error)}`
      )
    );

    return;
  }

  pendingRequest.resolve(message.result);
});

codexProcess.stderr.on("data", (chunk) => {
  const message = chunk.toString().trim();

  if (message) {
    console.error("Codex:", message);
  }
});

codexProcess.on("error", (error) => {
  console.error("Não foi possível iniciar o Codex App Server.");
  console.error(error.message);

  rejectPendingRequests(error);
});

codexProcess.on("close", (code) => {
  const error = new Error(
    `A conexão com o Codex foi encerrada com o código ${code}.`
  );

  rejectPendingRequests(error);

  if (!shuttingDown) {
    console.error(error.message);
  }
});

const codexReady = callCodex("initialize", {
  clientInfo: {
    name: "monitor_tokens",
    title: "Monitor de Tokens",
    version: "1.1.0",
  },
}).then(() => {
  sendCodexNotification("initialized");
  console.log("Conexão com o Codex estabelecida.");
});

codexReady.catch((error) => {
  console.error("Falha ao conectar com o Codex:");
  console.error(error.message);
});

/*
|--------------------------------------------------------------------------
| Cálculos do dashboard
|--------------------------------------------------------------------------
*/

function getDateKey(date) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: DASHBOARD_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);

  const values = Object.fromEntries(
    parts
      .filter((part) => part.type !== "literal")
      .map((part) => [part.type, part.value])
  );

  return `${values.year}-${values.month}-${values.day}`;
}

function classifyPace(usedPercent, expectedUsedPercent) {
  const difference = usedPercent - expectedUsedPercent;

  if (usedPercent >= 85) {
    return {
      level: "critical",
      label: "Crítico",
      recommendation: "Evite novas tarefas pesadas até a renovação.",
    };
  }

  if (difference >= 15) {
    return {
      level: "high",
      label: "Ritmo alto",
      recommendation: "Priorize apenas tarefas essenciais hoje.",
    };
  }

  if (difference >= 5) {
    return {
      level: "attention",
      label: "Atenção",
      recommendation: "Você pode continuar, mas monitore o consumo.",
    };
  }

  return {
    level: "comfortable",
    label: "Confortável",
    recommendation: "O consumo está compatível com a janela atual.",
  };
}

async function getDashboardData() {
  await codexReady;

  const [rateLimitResult, usageResult] = await Promise.all([
    callCodex("account/rateLimits/read"),
    callCodex("account/usage/read"),
  ]);

  const limit =
    rateLimitResult.rateLimitsByLimitId?.codex ??
    rateLimitResult.rateLimits;

  const primary = limit?.primary;

  if (
    !primary ||
    typeof primary.usedPercent !== "number" ||
    typeof primary.windowDurationMins !== "number" ||
    typeof primary.resetsAt !== "number"
  ) {
    throw new Error("O Codex não retornou um limite utilizável.");
  }

  const now = new Date();

  /*
   * Informações da janela semanal.
   */

  const usedPercent = Math.min(
    100,
    Math.max(0, primary.usedPercent)
  );

  const remainingPercent = 100 - usedPercent;

  const windowDurationMs =
    primary.windowDurationMins * 60 * 1000;

  const resetsAt = new Date(primary.resetsAt * 1000);

  const windowStartAt = new Date(
    resetsAt.getTime() - windowDurationMs
  );

  const elapsedMs = Math.min(
    windowDurationMs,
    Math.max(
      0,
      now.getTime() - windowStartAt.getTime()
    )
  );

  const expectedUsedPercent =
    windowDurationMs > 0
      ? (elapsedMs / windowDurationMs) * 100
      : 0;

  const remainingMs = Math.max(
    0,
    resetsAt.getTime() - now.getTime()
  );

  const remainingDays = remainingMs / DAY_IN_MS;

  const averageAvailablePerDay =
    remainingDays > 0
      ? remainingPercent / remainingDays
      : 0;

  const pace = classifyPace(
    usedPercent,
    expectedUsedPercent
  );

  /*
   * Informações de tokens diários.
   */

  const dailyBuckets = Array.isArray(
    usageResult.dailyUsageBuckets
  )
    ? usageResult.dailyUsageBuckets
    : [];

  const validDailyBuckets = dailyBuckets.filter(
    (bucket) =>
      bucket &&
      typeof bucket.startDate === "string"
  );

  const todayKey = getDateKey(now);
  const currentMonthKey = todayKey.slice(0, 7);

  const currentMonthBuckets = validDailyBuckets.filter(
    (bucket) =>
      bucket.startDate.startsWith(currentMonthKey)
  );

  const todayBucket = currentMonthBuckets.find(
    (bucket) => bucket.startDate === todayKey
  );

  const todayTokens = Number(todayBucket?.tokens) || 0;

  const monthTokens = currentMonthBuckets.reduce(
    (total, bucket) =>
      total + (Number(bucket.tokens) || 0),
    0
  );

  /*
   * A média utiliza preferencialmente os dias anteriores.
   * Assim, o dia de hoje ainda incompleto não reduz a média.
   */

  const previousActiveDays = currentMonthBuckets.filter(
    (bucket) =>
      bucket.startDate !== todayKey &&
      Number(bucket.tokens) > 0
  );

  const comparisonBuckets =
    previousActiveDays.length > 0
      ? previousActiveDays
      : currentMonthBuckets.filter(
          (bucket) => Number(bucket.tokens) > 0
        );

  const comparisonTokens = comparisonBuckets.reduce(
    (total, bucket) =>
      total + (Number(bucket.tokens) || 0),
    0
  );

  const averageActiveDayTokens =
    comparisonBuckets.length > 0
      ? comparisonTokens / comparisonBuckets.length
      : 0;

  const todayVsAveragePercent =
    averageActiveDayTokens > 0
      ? (todayTokens / averageActiveDayTokens) * 100
      : 0;

  /*
   * Cor utilizada pelo velocímetro principal.
   */

  const gaugeStatus =
    usedPercent >= 85
      ? "critical"
      : usedPercent >= 60
        ? "attention"
        : "normal";

  return {
    usedPercent,
    remainingPercent,
    windowDays: primary.windowDurationMins / 1440,
    windowStartAt: windowStartAt.toISOString(),
    resetsAt: resetsAt.toISOString(),
    plan: limit.planType ?? null,
    status: gaugeStatus,
    updatedAt: now.toISOString(),

    pace: {
      expectedUsedPercent,
      differencePercentagePoints:
        usedPercent - expectedUsedPercent,
      remainingDays,
      averageAvailablePerDay,
      level: pace.level,
      label: pace.label,
      recommendation: pace.recommendation,
    },

    daily: {
      todayTokens,
      monthTokens,
      activeDaysUsedForAverage:
        comparisonBuckets.length,
      averageActiveDayTokens,
      todayVsAveragePercent,
    },
  };
}

/*
|--------------------------------------------------------------------------
| Servidor HTTP
|--------------------------------------------------------------------------
*/

function setSecurityHeaders(response) {
  response.setHeader("X-Content-Type-Options", "nosniff");
  response.setHeader("Referrer-Policy", "no-referrer");

  response.setHeader(
    "Content-Security-Policy",
    [
      "default-src 'self'",
      "script-src 'self'",
      "style-src 'self'",
      "connect-src 'self'",
      "img-src 'self' data:",
    ].join("; ")
  );
}

function sendJson(response, statusCode, data) {
  setSecurityHeaders(response);

  response.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });

  response.end(JSON.stringify(data));
}

function sendFile(response, fileName) {
  const filePath = path.join(PUBLIC_DIRECTORY, fileName);
  const extension = path.extname(filePath).toLowerCase();

  fs.readFile(filePath, (error, content) => {
    if (error) {
      if (error.code === "ENOENT") {
        sendJson(response, 404, {
          error: "Arquivo não encontrado.",
        });

        return;
      }

      sendJson(response, 500, {
        error: "Não foi possível carregar o arquivo.",
      });

      return;
    }

    setSecurityHeaders(response);

    response.writeHead(200, {
      "Content-Type":
        MIME_TYPES[extension] ||
        "application/octet-stream",
      "Cache-Control": "no-cache",
    });

    response.end(content);
  });
}

const staticFiles = {
  "/": "index.html",
  "/index.html": "index.html",
  "/style.css": "style.css",
  "/app.js": "app.js",
};

const server = http.createServer(async (request, response) => {
  if (request.method !== "GET") {
    sendJson(response, 405, {
      error: "Método não permitido.",
    });

    return;
  }

  let pathname;

  try {
    const requestUrl = new URL(
      request.url,
      `http://${request.headers.host || HOST}`
    );

    pathname = requestUrl.pathname;
  } catch {
    sendJson(response, 400, {
      error: "Endereço inválido.",
    });

    return;
  }

  if (pathname === "/api/usage") {
    try {
      const dashboardData = await getDashboardData();
      sendJson(response, 200, dashboardData);
    } catch (error) {
      console.error("Erro ao buscar consumo:", error.message);

      sendJson(response, 500, {
        error: "Não foi possível consultar o consumo do Codex.",
        details: error.message,
      });
    }

    return;
  }

  const fileName = staticFiles[pathname];

  if (fileName) {
    sendFile(response, fileName);
    return;
  }

  sendJson(response, 404, {
    error: "Página não encontrada.",
  });
});

server.listen(PORT, HOST, () => {
  console.log(`Monitor iniciado em http://${HOST}:${PORT}`);
});

/*
|--------------------------------------------------------------------------
| Encerramento seguro
|--------------------------------------------------------------------------
*/

function shutdown() {
  if (shuttingDown) {
    return;
  }

  shuttingDown = true;

  console.log("\nEncerrando o monitor...");

  server.close(() => {
    if (!codexProcess.killed) {
      codexProcess.kill();
    }

    process.exit(0);
  });

  setTimeout(() => {
    if (!codexProcess.killed) {
      codexProcess.kill();
    }

    process.exit(0);
  }, 1500).unref();
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
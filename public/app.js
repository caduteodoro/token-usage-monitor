"use strict";

/*
|--------------------------------------------------------------------------
| Elementos da página
|--------------------------------------------------------------------------
*/

const elements = {
  appCard: document.getElementById("app-card"),
  paceCard: document.getElementById("pace-card"),

  gaugeProgress: document.getElementById("gauge-progress"),
  usedPercent: document.getElementById("used-percent"),
  remainingPercent: document.getElementById(
    "remaining-percent"
  ),

  statusValue: document.getElementById("status-value"),
  resetValue: document.getElementById("reset-value"),
  planValue: document.getElementById("plan-value"),
  updatedAt: document.getElementById("updated-at"),

  refreshButton: document.getElementById("refresh-button"),
  errorMessage: document.getElementById("error-message"),

  paceLabel: document.getElementById("pace-label"),
  todayTokens: document.getElementById("today-tokens"),
  todayVsAverage: document.getElementById(
    "today-vs-average"
  ),

  averageDayTokens: document.getElementById(
    "average-day-tokens"
  ),

  activeDays: document.getElementById("active-days"),
  monthTokens: document.getElementById("month-tokens"),
  dailyBudget: document.getElementById("daily-budget"),

  actualWeeklyPercent: document.getElementById(
    "actual-weekly-percent"
  ),

  expectedWeeklyPercent: document.getElementById(
    "expected-weekly-percent"
  ),

  actualPaceBar: document.getElementById(
    "actual-pace-bar"
  ),

  expectedPaceBar: document.getElementById(
    "expected-pace-bar"
  ),

  differencePoints: document.getElementById(
    "difference-points"
  ),

  remainingDays: document.getElementById(
    "remaining-days"
  ),

  recommendationText: document.getElementById(
    "recommendation-text"
  ),

  connectionStatus: document.querySelector(
    ".connection-status"
  ),

  connectionDot: document.querySelector(
    ".connection-dot"
  ),

  connectionText: document.querySelector(
    ".connection-status span:last-child"
  ),
};

let loading = false;

/*
|--------------------------------------------------------------------------
| Formatadores
|--------------------------------------------------------------------------
*/

const integerFormatter = new Intl.NumberFormat("pt-BR", {
  maximumFractionDigits: 0,
});

const decimalFormatter = new Intl.NumberFormat("pt-BR", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

const compactFormatter = new Intl.NumberFormat("pt-BR", {
  notation: "compact",
  minimumFractionDigits: 0,
  maximumFractionDigits: 1,
});

const dateTimeFormatter = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

const timeFormatter = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});

function formatPercentage(value, decimals = 0) {
  const safeValue = Number(value);

  if (!Number.isFinite(safeValue)) {
    return "—";
  }

  if (decimals === 0) {
    return `${integerFormatter.format(safeValue)}%`;
  }

  return `${decimalFormatter.format(safeValue)}%`;
}

function formatExactTokens(value) {
  const safeValue = Number(value);

  if (!Number.isFinite(safeValue)) {
    return "—";
  }

  return integerFormatter.format(safeValue);
}

function formatCompactTokens(value) {
  const safeValue = Number(value);

  if (!Number.isFinite(safeValue)) {
    return "—";
  }

  if (Math.abs(safeValue) < 1_000_000) {
    return integerFormatter.format(safeValue);
  }

  return compactFormatter.format(safeValue);
}

function formatDateTime(value) {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "—";
  }

  return dateTimeFormatter.format(date);
}

function formatTime(value) {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "—";
  }

  return timeFormatter.format(date);
}

function capitalize(value) {
  if (!value) {
    return "—";
  }

  const text = String(value);

  return text.charAt(0).toUpperCase() + text.slice(1);
}

function clampPercentage(value) {
  const number = Number(value);

  if (!Number.isFinite(number)) {
    return 0;
  }

  return Math.min(100, Math.max(0, number));
}

/*
|--------------------------------------------------------------------------
| Validação dos dados
|--------------------------------------------------------------------------
*/

function validateDashboardData(data) {
  if (!data || typeof data !== "object") {
    throw new Error("O servidor retornou dados inválidos.");
  }

  if (!Number.isFinite(data.usedPercent)) {
    throw new Error(
      "O percentual consumido não foi retornado."
    );
  }

  if (!Number.isFinite(data.remainingPercent)) {
    throw new Error(
      "O percentual disponível não foi retornado."
    );
  }

  if (!data.pace || typeof data.pace !== "object") {
    throw new Error(
      "Os dados de ritmo não foram retornados."
    );
  }

  if (!data.daily || typeof data.daily !== "object") {
    throw new Error(
      "Os dados de consumo diário não foram retornados."
    );
  }
}

/*
|--------------------------------------------------------------------------
| Textos de estado
|--------------------------------------------------------------------------
*/

function getGaugeStatusLabel(status) {
  const labels = {
    normal: "Normal",
    attention: "Atenção",
    critical: "Crítico",
  };

  return labels[status] || "Desconhecido";
}

function getDifferenceText(value) {
  const difference = Number(value);

  if (!Number.isFinite(difference)) {
    return "—";
  }

  const absoluteValue = decimalFormatter.format(
    Math.abs(difference)
  );

  if (difference > 0.5) {
    return `+${absoluteValue} p.p. acima`;
  }

  if (difference < -0.5) {
    return `${absoluteValue} p.p. abaixo`;
  }

  return "Dentro do esperado";
}

function getRemainingDaysText(value) {
  const days = Number(value);

  if (!Number.isFinite(days)) {
    return "—";
  }

  if (days <= 0) {
    return "Renovando";
  }

  if (days < 1) {
    const hours = Math.max(1, Math.ceil(days * 24));
    return `${hours} h`;
  }

  return `${decimalFormatter.format(days)} dias`;
}

function getTodayComparisonText(value, averageTokens) {
  const comparison = Number(value);
  const average = Number(averageTokens);

  if (
    !Number.isFinite(comparison) ||
    !Number.isFinite(average) ||
    average <= 0
  ) {
    return "Sem histórico";
  }

  return formatPercentage(comparison, 1);
}

/*
|--------------------------------------------------------------------------
| Renderização do velocímetro
|--------------------------------------------------------------------------
*/

function renderGauge(data) {
  const usedPercent = clampPercentage(
    data.usedPercent
  );

  const remainingPercent = clampPercentage(
    data.remainingPercent
  );

  elements.appCard.dataset.status =
    data.status || "normal";

  elements.gaugeProgress.style.strokeDasharray =
    `${usedPercent} ${100 - usedPercent}`;

  elements.gaugeProgress.setAttribute(
    "aria-label",
    `${formatPercentage(usedPercent)} consumido`
  );

  elements.usedPercent.textContent =
    formatPercentage(usedPercent);

  elements.remainingPercent.textContent =
    formatPercentage(remainingPercent);

  elements.statusValue.textContent =
    getGaugeStatusLabel(data.status);

  elements.resetValue.textContent =
    formatDateTime(data.resetsAt);

  elements.planValue.textContent =
    capitalize(data.plan);

  elements.updatedAt.textContent =
    `Atualizado às ${formatTime(data.updatedAt)}`;
}

/*
|--------------------------------------------------------------------------
| Renderização dos tokens diários
|--------------------------------------------------------------------------
*/

function renderDailyUsage(daily) {
  const todayTokens = Number(daily.todayTokens) || 0;

  const averageTokens =
    Number(daily.averageActiveDayTokens) || 0;

  const monthTokens = Number(daily.monthTokens) || 0;

  const activeDays =
    Number(daily.activeDaysUsedForAverage) || 0;

  elements.todayTokens.textContent =
    formatExactTokens(todayTokens);

  elements.todayTokens.title =
    `${formatExactTokens(todayTokens)} tokens`;

  elements.averageDayTokens.textContent =
    formatCompactTokens(averageTokens);

  elements.averageDayTokens.title =
    `${formatExactTokens(averageTokens)} tokens`;

  elements.monthTokens.textContent =
    formatCompactTokens(monthTokens);

  elements.monthTokens.title =
    `${formatExactTokens(monthTokens)} tokens`;

  elements.activeDays.textContent =
    integerFormatter.format(activeDays);

  elements.todayVsAverage.textContent =
    getTodayComparisonText(
      daily.todayVsAveragePercent,
      averageTokens
    );
}

/*
|--------------------------------------------------------------------------
| Renderização do ritmo semanal
|--------------------------------------------------------------------------
*/

function renderPace(usedPercent, pace) {
  const expectedPercent = clampPercentage(
    pace.expectedUsedPercent
  );

  const actualPercent = clampPercentage(
    usedPercent
  );

  const averageAvailablePerDay = Number(
    pace.averageAvailablePerDay
  );

  elements.paceCard.dataset.pace =
    pace.level || "attention";

  elements.paceLabel.textContent =
    pace.label || "Calculando";

  elements.actualWeeklyPercent.textContent =
    formatPercentage(actualPercent);

  elements.expectedWeeklyPercent.textContent =
    formatPercentage(expectedPercent, 1);

  elements.actualPaceBar.style.width =
    `${actualPercent}%`;

  elements.expectedPaceBar.style.width =
    `${expectedPercent}%`;

  elements.differencePoints.textContent =
    getDifferenceText(
      pace.differencePercentagePoints
    );

  elements.remainingDays.textContent =
    getRemainingDaysText(pace.remainingDays);

  elements.dailyBudget.textContent =
    Number.isFinite(averageAvailablePerDay)
      ? `${decimalFormatter.format(
          averageAvailablePerDay
        )} p.p.`
      : "—";

  elements.dailyBudget.title =
    "Percentual médio do limite disponível por dia restante";

  elements.recommendationText.textContent =
    pace.recommendation ||
    "Continue monitorando o consumo.";
}

/*
|--------------------------------------------------------------------------
| Estado da conexão
|--------------------------------------------------------------------------
*/

function setConnectionState(connected) {
  if (connected) {
    elements.connectionText.textContent = "Conectado";
    elements.connectionDot.style.backgroundColor =
      "var(--green)";

    return;
  }

  elements.connectionText.textContent = "Sem resposta";
  elements.connectionDot.style.backgroundColor =
    "var(--red)";
}

function showError(message) {
  elements.errorMessage.textContent = message;
  elements.errorMessage.hidden = false;

  setConnectionState(false);
}

function hideError() {
  elements.errorMessage.hidden = true;
  elements.errorMessage.textContent = "";

  setConnectionState(true);
}

/*
|--------------------------------------------------------------------------
| Consulta à API local
|--------------------------------------------------------------------------
*/

async function loadDashboard() {
  if (loading) {
    return;
  }

  loading = true;

  elements.refreshButton.disabled = true;
  elements.refreshButton.textContent = "Atualizando...";

  try {
    const response = await fetch("/api/usage", {
      method: "GET",
      headers: {
        Accept: "application/json",
      },
      cache: "no-store",
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(
        data.details ||
          data.error ||
          "Não foi possível consultar o Codex."
      );
    }

    validateDashboardData(data);

    renderGauge(data);
    renderDailyUsage(data.daily);
    renderPace(data.usedPercent, data.pace);

    hideError();
  } catch (error) {
    console.error("Erro ao atualizar dashboard:", error);

    showError(
      error.message ||
        "Não foi possível atualizar o dashboard."
    );
  } finally {
    loading = false;

    elements.refreshButton.disabled = false;
    elements.refreshButton.textContent = "Atualizar";
  }
}

/*
|--------------------------------------------------------------------------
| Eventos
|--------------------------------------------------------------------------
*/

elements.refreshButton.addEventListener(
  "click",
  loadDashboard
);

loadDashboard();

setInterval(() => {
  if (!document.hidden) {
    loadDashboard();
  }
}, 60_000);
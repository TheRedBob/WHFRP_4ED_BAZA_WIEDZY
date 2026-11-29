import { CATALOG } from "./catalog.js";
import { parseCsv } from "./csv.js";
import {
  renderEmptyResults,
  renderEntries,
  renderFilters,
  renderNavigation,
  renderPageHeading,
  setStatus,
} from "./view.js";

const elements = {
  navigation: document.querySelector("#dataset-navigation"),
  category: document.querySelector("#page-category"),
  title: document.querySelector("#page-title"),
  description: document.querySelector("#page-description"),
  search: document.querySelector("#search-input"),
  filters: document.querySelector("#filters"),
  count: document.querySelector("#results-count"),
  status: document.querySelector("#status-message"),
  retry: document.querySelector("#retry-button"),
  entries: document.querySelector("#entry-list"),
};

const advancementTables = [
  { min: 0, max: 5, characteristic: 25, skill: 10 },
  { min: 6, max: 10, characteristic: 30, skill: 15 },
  { min: 11, max: 15, characteristic: 40, skill: 20 },
  { min: 16, max: 20, characteristic: 50, skill: 30 },
  { min: 21, max: 25, characteristic: 70, skill: 40 },
  { min: 26, max: 30, characteristic: 90, skill: 60 },
  { min: 31, max: 35, characteristic: 120, skill: 80 },
  { min: 36, max: 40, characteristic: 150, skill: 110 },
  { min: 41, max: 45, characteristic: 190, skill: 140 },
  { min: 46, max: 50, characteristic: 230, skill: 180 },
];

const plannedAdvancements = [];
let calculatorElements = null;

const recordsByList = new Map();
const pendingRequests = new Map();
let activeList = null;
let activeCategory = "";
let selectedFilters = {};

function findList(listId) {
  for (const category of CATALOG) {
    const list = category.lists.find((item) => item.id === listId);
    if (list) {
      return { category: category.category, list };
    }
  }

  return null;
}

function updateResults() {
  if (!activeList || !recordsByList.has(activeList.id)) {
    return;
  }

  const records = recordsByList.get(activeList.id);
  const query = elements.search.value.trim().toLocaleLowerCase("pl");
  const filteredRecords = records.filter((record) => {
    const matchesSearch =
      query === "" ||
      activeList.columns.some((column) =>
        record[column].toLocaleLowerCase("pl").includes(query),
      );
    const matchesFilters = activeList.filters.every(
      (column) =>
        !selectedFilters[column] || record[column] === selectedFilters[column],
    );
    return matchesSearch && matchesFilters;
  });

  elements.count.textContent = `${filteredRecords.length} z ${records.length} wpisów`;
  if (filteredRecords.length === 0 && records.length > 0) {
    renderEmptyResults(elements.entries, "Nie znaleziono wpisów pasujących do filtrów.");
    return;
  }

  renderEntries(elements.entries, activeList, filteredRecords);
}

function costForAdvancement(type, previousAdvancements) {
  const cappedPrevious = Math.min(Math.max(previousAdvancements, 0), 50);
  const bracket = advancementTables.find(
    (range) => cappedPrevious >= range.min && cappedPrevious <= range.max,
  );
  if (!bracket) {
    return type === "characteristic" ? 230 : 180;
  }
  return type === "characteristic" ? bracket.characteristic : bracket.skill;
}

function calculateCharacteristicOrSkill(type, current, amount) {
  let cost = 0;
  const safeAmount = Math.max(0, Math.floor(amount));
  for (let index = 0; index < safeAmount; index += 1) {
    cost += costForAdvancement(type, current + index);
  }
  return cost;
}

function calculateTalent(currentLevel, amount) {
  let cost = 0;
  const safeAmount = Math.max(0, Math.floor(amount));
  for (let index = 0; index < safeAmount; index += 1) {
    cost += 100 * (currentLevel + index + 1);
  }
  return cost;
}

function formatPd(cost) {
  return `${cost.toLocaleString("pl-PL")} PD`;
}

function setListControlsVisible(visible) {
  document.querySelector(".toolbar").hidden = !visible;
  elements.filters.hidden = !visible;
  document.querySelector(".results-bar").hidden = !visible;
  document.querySelector(".status-row").hidden = !visible;
}

function createCalculatorField(labelText, inputId, inputType = "number", value = "0") {
  const label = document.createElement("label");
  label.className = "calculator-field";

  const labelElement = document.createElement("span");
  labelElement.className = "calculator-label";
  labelElement.textContent = labelText;
  label.append(labelElement);

  const input = document.createElement("input");
  input.id = inputId;
  input.type = inputType;
  input.value = value;
  if (inputType === "number") {
    input.min = "0";
  }
  label.append(input);
  return { label, input };
}

function findCatalogList(listId) {
  for (const category of CATALOG) {
    const list = category.lists.find((item) => item.id === listId);
    if (list) {
      return list;
    }
  }
  return null;
}

async function populateCalculatorNameField(type) {
  if (!calculatorElements) {
    return;
  }

  const requestId = (calculatorElements.nameRequestId ?? 0) + 1;
  calculatorElements.nameRequestId = requestId;
  const container = calculatorElements.nameFieldContainer;
  container.replaceChildren();

  let listId = null;
  let placeholder = "np. Siła, Unik";
  if (type === "skill") {
    listId = "umiejetnosci";
  } else if (type === "talent") {
    listId = "talenty";
  } else if (type === "profession-full" || type === "profession-incomplete") {
    placeholder = "Nazwij zmianę Profesji";
  }

  if (!listId) {
    const nameField = createCalculatorField("Nazwa", "calc-name", "text", "");
    nameField.input.placeholder = placeholder;
    container.append(nameField.label);
    calculatorElements.name = nameField.input;
    return;
  }

  const label = document.createElement("label");
  label.className = "calculator-field";
  const labelElement = document.createElement("span");
  labelElement.className = "calculator-label";
  labelElement.textContent = "Nazwa";
  const select = document.createElement("select");
  select.id = "calc-name";

  const loadingOption = document.createElement("option");
  loadingOption.value = "";
  loadingOption.textContent = "Wczytywanie listy...";
  select.append(loadingOption);
  label.append(labelElement, select);
  container.append(label);
  calculatorElements.name = select;

  try {
    const list = findCatalogList(listId);
    const records = await loadList(list);
    const names = [
      ...new Set(records.map((record) => record.Nazwa).filter(Boolean)),
    ].sort((first, second) => first.localeCompare(second, "pl"));

    if (calculatorElements.nameRequestId !== requestId || calculatorElements.type.value !== type) {
      return;
    }
    select.replaceChildren();
    const chooseOption = document.createElement("option");
    chooseOption.value = "";
    chooseOption.textContent = "Wybierz z listy";
    select.append(chooseOption);
    names.forEach((name) => {
      const option = document.createElement("option");
      option.value = name;
      option.textContent = name;
      select.append(option);
    });
  } catch (error) {
    if (calculatorElements.nameRequestId !== requestId || calculatorElements.type.value !== type) {
      return;
    }
    select.replaceChildren();
    const fallbackOption = document.createElement("option");
    fallbackOption.value = "";
    fallbackOption.textContent = "Nie udało się wczytać listy";
    select.append(fallbackOption);
  }
}

function updateCalculatorPreview() {
  if (!calculatorElements) {
    return;
  }

  const type = calculatorElements.type.value;
  let cost = 0;
  if (type === "characteristic") {
    cost = calculateCharacteristicOrSkill(
      type,
      Number(calculatorElements.current?.input.value) || 0,
      Number(calculatorElements.amount?.input.value) || 0,
    );
  } else if (type === "skill") {
    cost = calculateCharacteristicOrSkill(
      type,
      Number(calculatorElements.current?.input.value) || 0,
      Number(calculatorElements.amount?.input.value) || 0,
    );
  } else if (type === "talent") {
    cost = calculateTalent(
      Number(calculatorElements.current?.input.value) || 0,
      Number(calculatorElements.amount?.input.value) || 0,
    );
  } else if (type === "profession-full") {
    cost = 100;
  } else if (type === "profession-incomplete") {
    cost = 200;
  }

  calculatorElements.preview.textContent = formatPd(cost);
}

function updateCalculatorFields() {
  if (!calculatorElements) {
    return;
  }

  const type = calculatorElements.type.value;
  const fields = calculatorElements.dynamicFields;
  fields.replaceChildren();
  calculatorElements.current = null;
  calculatorElements.amount = null;

  if (type === "characteristic" || type === "skill") {
    const current = createCalculatorField("Aktualna liczba rozwinięć", "calc-current");
    current.input.max = "50";
    const amount = createCalculatorField("Ile rozwinięć dodać", "calc-amount");
    amount.input.max = "50";
    amount.input.value = "1";
    fields.append(current.label, amount.label);
    calculatorElements.current = current;
    calculatorElements.amount = amount;
  } else if (type === "talent") {
    const current = createCalculatorField("Aktualny poziom talentu", "calc-current");
    const amount = createCalculatorField("Ile poziomów dokupić", "calc-amount");
    amount.input.value = "1";
    fields.append(current.label, amount.label);
    calculatorElements.current = current;
    calculatorElements.amount = amount;
  }

  fields.querySelectorAll("input").forEach((input) => {
    input.addEventListener("input", updateCalculatorPreview);
  });
  populateCalculatorNameField(type);
  updateCalculatorPreview();
}

function renderPlannedAdvancements() {
  if (!calculatorElements) {
    return;
  }

  const fragment = document.createDocumentFragment();
  plannedAdvancements.forEach((item, index) => {
    const row = document.createElement("li");
    row.className = "planned-row";

    const copy = document.createElement("div");
    copy.className = "planned-copy";
    copy.append(
      Object.assign(document.createElement("strong"), {
        className: "planned-name",
        textContent: item.name,
      }),
    );
    copy.append(
      Object.assign(document.createElement("span"), {
        className: "planned-details",
        textContent: item.details,
      }),
    );

    const cost = document.createElement("strong");
    cost.className = "planned-cost";
    cost.textContent = formatPd(item.cost);

    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "calculator-remove";
    remove.textContent = "Usuń";
    remove.setAttribute("aria-label", `Usuń: ${item.name}`);
    remove.addEventListener("click", () => {
      plannedAdvancements.splice(index, 1);
      renderPlannedAdvancements();
    });

    row.append(copy, cost, remove);
    fragment.append(row);
  });

  calculatorElements.planned.replaceChildren(fragment);
  const total = plannedAdvancements.reduce((sum, item) => sum + item.cost, 0);
  calculatorElements.total.textContent = formatPd(total);
  calculatorElements.empty.hidden = plannedAdvancements.length > 0;
  elements.count.textContent = `${plannedAdvancements.length} zaplanowanych pozycji`;
}

function createAdvancementTable() {
  const table = document.createElement("table");
  table.className = "cost-table";

  const thead = document.createElement("thead");
  const headRow = document.createElement("tr");
  ["Poprzednie rozwinięcia", "Cecha", "Umiejętność"].forEach((text) => {
    const th = document.createElement("th");
    th.scope = "col";
    th.textContent = text;
    headRow.append(th);
  });
  thead.append(headRow);
  table.append(thead);

  const tbody = document.createElement("tbody");
  advancementTables.forEach((range) => {
    const row = document.createElement("tr");
    [range.min === range.max ? `${range.min}` : `${range.min}-${range.max}`,
      `${range.characteristic} PD`,
      `${range.skill} PD`].forEach((text) => {
      const cell = document.createElement("td");
      cell.textContent = text;
      row.append(cell);
    });
    tbody.append(row);
  });
  table.append(tbody);
  return table;
}

function renderCalculator() {
  setListControlsVisible(false);
  elements.description.textContent =
    "Zaplanuj rozwinięcia postaci i sprawdzaj łączny koszt punktów doświadczenia.";
  elements.count.textContent = `${plannedAdvancements.length} zaplanowanych pozycji`;

  const calculator = document.createElement("div");
  calculator.className = "calculator";

  const form = document.createElement("div");
  form.className = "calculator-form";

  const typeField = document.createElement("label");
  typeField.className = "calculator-field";
  const typeLabel = document.createElement("span");
  typeLabel.className = "calculator-label";
  typeLabel.textContent = "Typ rozwinięcia";
  const typeSelect = document.createElement("select");
  typeSelect.id = "calc-type";
  [
    ["characteristic", "Cecha"],
    ["skill", "Umiejętność"],
    ["talent", "Talent"],
    ["profession-full", "Zmiana Profesji (pełna)"],
    ["profession-incomplete", "Zmiana Profesji (niepełna)"],
  ].forEach(([value, text]) => {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = text;
    typeSelect.append(option);
  });
  typeField.append(typeLabel, typeSelect);

  const nameFieldContainer = document.createElement("div");
  nameFieldContainer.className = "calculator-name-field";

  const dynamicFields = document.createElement("div");
  dynamicFields.className = "calculator-dynamic";

  const previewCard = document.createElement("div");
  previewCard.className = "cost-preview";
  previewCard.append(
    Object.assign(document.createElement("span"), {
      className: "calculator-label",
      textContent: "Koszt bieżący",
    }),
  );
  const preview = document.createElement("strong");
  preview.className = "cost-preview-value";
  previewCard.append(preview);

  form.append(typeField, nameFieldContainer, dynamicFields, previewCard);

  const addButton = document.createElement("button");
  addButton.type = "button";
  addButton.className = "calculator-add";
  addButton.textContent = "Dodaj do listy";

  const plannedHeader = document.createElement("div");
  plannedHeader.className = "planned-header";
  plannedHeader.append(
    Object.assign(document.createElement("h2"), {
      className: "calculator-section-title",
      textContent: "Lista zaplanowanych rozwinięć",
    }),
  );
  const clearButton = document.createElement("button");
  clearButton.type = "button";
  clearButton.className = "calculator-clear";
  clearButton.textContent = "Wyczyść";
  plannedHeader.append(clearButton);

  const planned = document.createElement("ul");
  planned.className = "planned-list";
  const empty = document.createElement("p");
  empty.className = "empty-results";
  empty.textContent = "Lista planowanych rozwinięć jest pusta.";

  const totalRow = document.createElement("div");
  totalRow.className = "total-row";
  totalRow.append(
    Object.assign(document.createElement("span"), {
      textContent: "Łączny koszt PD",
    }),
  );
  const total = document.createElement("strong");
  total.className = "total-value";
  totalRow.append(total);

  const cheatSheet = document.createElement("section");
  cheatSheet.className = "cheat-sheet";
  cheatSheet.append(
    Object.assign(document.createElement("h2"), {
      className: "calculator-section-title",
      textContent: "Ściągawka kosztów",
    }),
  );
  const tables = document.createElement("div");
  tables.className = "cheat-sheet-grid";

  const progressionCard = document.createElement("div");
  progressionCard.className = "cheat-card";
  progressionCard.append(
    Object.assign(document.createElement("h3"), {
      className: "cheat-card-title",
      textContent: "Cechy i umiejętności",
    }),
  );
  progressionCard.append(createAdvancementTable());

  const talentCard = document.createElement("div");
  talentCard.className = "cheat-card";
  talentCard.append(
    Object.assign(document.createElement("h3"), {
      className: "cheat-card-title",
      textContent: "Talenty i zmiana Profesji",
    }),
  );
  const talentText = document.createElement("p");
  talentText.className = "cheat-text";
  talentText.textContent =
    "Talent (+1 poziom): 100 PD × aktualny numer poziomu. Dla kolejnych poziomów koszty sumują się.";
  const professionText = document.createElement("p");
  professionText.className = "cheat-text";
  professionText.textContent =
    "Zmiana Profesji: 100 PD z pełnie rozwiniętej Profesji lub 200 PD z niekompletnie rozwiniętej Profesji.";
  talentCard.append(talentText, professionText);

  tables.append(progressionCard, talentCard);
  cheatSheet.append(tables);

  calculator.append(form, addButton, plannedHeader, planned, empty, totalRow, cheatSheet);
  elements.entries.replaceChildren(calculator);

  calculatorElements = {
    type: typeSelect,
    name: null,
    nameFieldContainer,
    dynamicFields,
    preview,
    planned,
    empty,
    total,
    current: null,
    amount: null,
  };

  typeSelect.addEventListener("change", updateCalculatorFields);
  updateCalculatorFields();

  addButton.addEventListener("click", () => {
    const type = typeSelect.value;
    let cost = 0;
    let details = "";
    let defaultName = "";

    if (type === "characteristic" || type === "skill") {
      const current = Math.max(0, Number(calculatorElements.current.input.value) || 0);
      const amount = Math.max(0, Math.floor(Number(calculatorElements.amount.input.value) || 0));
      if (amount === 0) {
        return;
      }
      cost = calculateCharacteristicOrSkill(type, current, amount);
      defaultName = type === "characteristic" ? "Cecha" : "Umiejętność";
      details = `${amount} rozwinięcie/-a od liczby poprzednich: ${current}`;
    } else if (type === "talent") {
      const current = Math.max(0, Number(calculatorElements.current.input.value) || 0);
      const amount = Math.max(0, Math.floor(Number(calculatorElements.amount.input.value) || 0));
      if (amount === 0) {
        return;
      }
      cost = calculateTalent(current, amount);
      defaultName = "Talent";
      details = `${amount} poziom/-y od poziomu: ${current}`;
    } else {
      cost = type === "profession-full" ? 100 : 200;
      defaultName =
        type === "profession-full"
          ? "Zmiana Profesji (pełna)"
          : "Zmiana Profesji (niepełna)";
      details = "Jednorazowy koszt zmiany Profesji";
    }

    const customName = calculatorElements.name?.value?.trim() ?? "";
    plannedAdvancements.push({
      name: customName || defaultName,
      details,
      cost,
    });
    renderPlannedAdvancements();
  });

  clearButton.addEventListener("click", () => {
    plannedAdvancements.splice(0);
    renderPlannedAdvancements();
  });

  renderPlannedAdvancements();
}

function loadList(list) {
  if (recordsByList.has(list.id)) {
    return Promise.resolve(recordsByList.get(list.id));
  }
  if (pendingRequests.has(list.id)) {
    return pendingRequests.get(list.id);
  }
  if (!list.csvUrl.trim()) {
    return Promise.reject(
      new Error(`Dodaj link CSV tej zakładki w polu csvUrl w pliku js/catalog.js.`),
    );
  }

  const request = fetch(list.csvUrl)
    .then((response) => {
      if (!response.ok) {
        throw new Error(`Serwer odpowiedział kodem ${response.status}.`);
      }
      return response.text();
    })
    .then((csvText) => {
      const records = parseCsv(csvText, list.columns);
      recordsByList.set(list.id, records);
      return records;
    })
    .finally(() => pendingRequests.delete(list.id));

  pendingRequests.set(list.id, request);
  return request;
}

async function showList(listId) {
  const selection = findList(listId);
  if (!selection) {
    return;
  }

  activeList = selection.list;
  activeCategory = selection.category;
  selectedFilters = {};

  if (activeList.id === "kalkulator-pd") {
    calculatorElements = null;
    elements.search.value = "";
    elements.search.disabled = true;
    elements.filters.replaceChildren();
    renderPageHeading(activeCategory, activeList, elements.title, elements.category);
    renderNavigation(elements.navigation, CATALOG, activeList.id, showList);
    setStatus(elements.status, elements.retry, "");
    renderCalculator();
    return;
  }

  setListControlsVisible(true);
  elements.search.value = "";
  elements.search.disabled = false;
  elements.search.placeholder = `Szukaj w: ${activeList.columns.join(", ")}…`;
  elements.description.textContent = "Wyszukuj wpisy i filtruj dane z tej listy.";
  elements.count.textContent = "Wczytywanie…";
  elements.entries.replaceChildren();
  elements.filters.replaceChildren();
  renderPageHeading(activeCategory, activeList, elements.title, elements.category);
  renderNavigation(elements.navigation, CATALOG, activeList.id, showList);
  setStatus(elements.status, elements.retry, "Wczytywanie danych…");

  try {
    const records = await loadList(activeList);
    if (activeList.id !== listId) {
      return;
    }

    renderFilters(
      elements.filters,
      activeList,
      records,
      selectedFilters,
      (column, value) => {
        selectedFilters[column] = value;
        updateResults();
      },
    );
    updateResults();
    setStatus(
      elements.status,
      elements.retry,
      records.length === 0 ? "Ta lista nie zawiera żadnych wpisów." : "",
    );
  } catch (error) {
    if (activeList.id !== listId) {
      return;
    }

    elements.count.textContent = "0 wpisów";
    setStatus(
      elements.status,
      elements.retry,
      "Wystąpił błąd podczas wczytywania danych.",
      true,
    );
  }
}

elements.search.addEventListener("input", updateResults);
elements.retry.addEventListener("click", () => {
  if (activeList) {
    showList(activeList.id);
  }
});

renderNavigation(elements.navigation, CATALOG, null, showList);

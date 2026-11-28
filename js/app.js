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

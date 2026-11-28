const LONG_TEXT_COLUMNS = new Set(["Opis", "Zalety i wady"]);

function createTextElement(tagName, className, text) {
  const element = document.createElement(tagName);
  element.className = className;
  element.textContent = text;
  return element;
}

function appendFormattedText(parent, text) {
  text.split(/\r?\n(?:[ \t]*\r?\n)+/).forEach((paragraph) => {
    const element = document.createElement("p");
    element.textContent = paragraph;
    parent.append(element);
  });
}

function createNavigationLink(list, activeId, onSelect) {
  const button = document.createElement("button");
  button.className = "dataset-link";
  button.type = "button";
  button.textContent = list.name;
  button.dataset.listId = list.id;
  button.setAttribute("aria-current", list.id === activeId ? "page" : "false");
  button.addEventListener("click", () => onSelect(list.id));
  return button;
}

export function renderNavigation(navigation, catalog, activeId, onSelect) {
  const groups = document.createDocumentFragment();

  catalog.forEach((category) => {
    const group = document.createElement("section");
    group.className = "nav-category";
    group.append(createTextElement("h3", "nav-category-title", category.category));

    const sections = new Map();
    category.lists.forEach((list) => {
      const sectionName = list.section ?? "";
      if (!sections.has(sectionName)) {
        const section = document.createElement("div");
        section.className = "nav-section";
        if (sectionName) {
          section.append(createTextElement("h4", "nav-section-title", sectionName));
        }
        sections.set(sectionName, section);
        group.append(section);
      }
      sections
        .get(sectionName)
        .append(createNavigationLink(list, activeId, onSelect));
    });

    groups.append(group);
  });

  navigation.replaceChildren(groups);
}

export function renderPageHeading(category, list, pageTitle, pageCategory) {
  pageTitle.textContent = list.name;
  pageCategory.textContent = list.section
    ? `${category} · ${list.section}`
    : category;
}

export function renderFilters(container, list, records, selectedFilters, onChange) {
  const filters = document.createDocumentFragment();

  list.filters.forEach((column) => {
    const values = [
      ...new Set(records.map((record) => record[column]).filter(Boolean)),
    ].sort((first, second) => first.localeCompare(second, "pl"));

    if (values.length === 0) {
      return;
    }

    const label = document.createElement("label");
    label.className = "filter-field";
    label.append(createTextElement("span", "filter-label", column));

    const select = document.createElement("select");
    select.setAttribute("aria-label", `Filtruj według pola: ${column}`);
    select.dataset.filterColumn = column;

    const allValuesOption = document.createElement("option");
    allValuesOption.value = "";
    allValuesOption.textContent = `Wszystkie: ${column}`;
    select.append(allValuesOption);

    values.forEach((value) => {
      const option = document.createElement("option");
      option.value = value;
      option.textContent = value;
      select.append(option);
    });

    select.value = selectedFilters[column] ?? "";
    select.addEventListener("change", () => onChange(column, select.value));
    label.append(select);
    filters.append(label);
  });

  container.replaceChildren(filters);
}

export function renderEntries(container, list, records) {
  const entries = document.createDocumentFragment();

  records.forEach((record) => {
    const card = document.createElement("article");
    card.className = "entry-card";

    const name = createTextElement("h2", "entry-title", record.Nazwa);
    card.append(name);

    const fields = document.createElement("dl");
    fields.className = "entry-fields";

    list.columns
      .filter((column) => column !== "Nazwa" && !LONG_TEXT_COLUMNS.has(column))
      .forEach((column) => {
        const value = record[column];
        if (!value) {
          return;
        }

        const field = document.createElement("div");
        field.className = "entry-field";
        field.append(createTextElement("dt", "entry-label", column));
        field.append(createTextElement("dd", "entry-value", value));
        fields.append(field);
      });

    if (fields.childElementCount > 0) {
      card.append(fields);
    }

    list.columns
      .filter((column) => LONG_TEXT_COLUMNS.has(column))
      .forEach((column) => {
        const value = record[column];
        if (!value) {
          return;
        }

        const description = document.createElement("section");
        description.className = "entry-description";
        description.append(createTextElement("h3", "entry-label", column));
        appendFormattedText(description, value);
        card.append(description);
      });

    entries.append(card);
  });

  container.replaceChildren(entries);
}

export function renderEmptyResults(container, message) {
  container.replaceChildren(createTextElement("p", "empty-results", message));
}

export function setStatus(statusElement, retryButton, message, isError = false) {
  statusElement.textContent = message;
  statusElement.classList.toggle("is-error", isError);
  retryButton.hidden = !isError;
}

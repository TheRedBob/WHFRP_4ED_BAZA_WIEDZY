function detectDelimiter(csvText) {
  const firstLine = csvText.split(/\r?\n/, 1)[0] ?? "";
  return firstLine.includes("\t") ? "\t" : ",";
}

function parseRows(csvText, delimiter) {
  const rows = [];
  let row = [];
  let field = "";
  let insideQuotes = false;

  for (let index = 0; index < csvText.length; index += 1) {
    const character = csvText[index];

    if (insideQuotes) {
      if (character === '"') {
        if (csvText[index + 1] === '"') {
          field += '"';
          index += 1;
        } else {
          insideQuotes = false;
        }
      } else {
        field += character;
      }
      continue;
    }

    if (character === '"' && field.trim() === "") {
      field = "";
      insideQuotes = true;
    } else if (character === delimiter) {
      row.push(field);
      field = "";
    } else if (character === "\n" || character === "\r") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
      if (character === "\r" && csvText[index + 1] === "\n") {
        index += 1;
      }
    } else {
      field += character;
    }
  }

  if (insideQuotes) {
    throw new Error("Plik CSV zawiera niedomknięty cudzysłów.");
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  return rows;
}

export function parseCsv(csvText, expectedColumns) {
  const normalizedText = csvText.replace(/^\uFEFF/, "");
  const delimiter = detectDelimiter(normalizedText);
  const rows = parseRows(normalizedText, delimiter);
  const headers = rows.shift();

  if (!headers) {
    throw new Error("Plik CSV jest pusty.");
  }

  const columnIndexes = new Map(
    headers.map((header, index) => [header.trim(), index]),
  );
  const missingColumns = expectedColumns.filter(
    (column) => !columnIndexes.has(column),
  );

  if (missingColumns.length > 0) {
    throw new Error(`Brak wymaganych kolumn: ${missingColumns.join(", ")}.`);
  }

  return rows
    .filter((values) => values.some((value) => value.trim() !== ""))
    .map((values) =>
      Object.fromEntries(
        expectedColumns.map((column) => [
          column,
          values[columnIndexes.get(column)]?.trim() ?? "",
        ]),
      ),
    )
    .filter((record) => record.Nazwa?.trim() !== "");
}

const sampleWorkspace = [
  {
    name: "customers",
    raw: `customer_id,full_name,email,signup_date,region,status,lifetime_value
C001,Aisha Rao,aisha.rao@example.com,2024-01-18,South,active,18420.50
C002,Marcus Lee,marcus.lee@example.com,2023-11-02,West,active,7620.00
C003,Elena Gomez,elena.gomez@example.com,2023-05-29,North,paused,1120.25
C004,Noah Chen,noah.chen@example.com,2024-03-12,East,active,9850.75
C005,Priya Nair,priya.nair@example.com,2022-09-14,South,churned,2180.10`
  },
  {
    name: "orders",
    raw: `order_id,customer_id,order_date,channel,total_amount,payment_status
O1001,C001,2025-02-01,web,420.50,paid
O1002,C002,2025-02-04,partner,980.00,paid
O1003,C001,2025-02-08,web,125.25,refunded
O1004,C004,2025-02-12,mobile,640.00,paid
O1005,C005,2025-02-14,web,74.99,pending`
  },
  {
    name: "support_tickets",
    raw: `ticket_id,customer_id,created_at,category,priority,resolution_hours,csat_score
T8001,C001,2025-02-02,billing,medium,12,4
T8002,C003,2025-02-07,access,high,38,2
T8003,C004,2025-02-11,shipping,low,6,5
T8004,C002,2025-02-15,returns,medium,18,3
T8005,C005,2025-02-17,billing,high,52,1`
  }
];

const definitionHints = [
  [/customer.*id|client.*id|account.*id/i, "Unique customer reference used to connect customer activity across systems."],
  [/order.*id|transaction.*id|invoice.*id/i, "Unique commercial transaction reference for order tracking and reconciliation."],
  [/ticket.*id|case.*id/i, "Unique service interaction reference used for support operations and escalation tracking."],
  [/email/i, "Email address used for customer contact, identity matching, or notification workflows."],
  [/phone|mobile/i, "Phone number used for contact, verification, or customer service workflows."],
  [/name|full_name/i, "Human-readable person or entity name used for display, search, and matching."],
  [/date|created|updated|signup|timestamp|time/i, "Calendar or timestamp value used to sequence events and analyze recency."],
  [/region|country|state|city|market/i, "Geographic classification used for segmentation, reporting, and access policies."],
  [/status|stage|state/i, "Lifecycle or processing state used to monitor workflow progress."],
  [/amount|value|price|cost|revenue|total/i, "Monetary measure used in financial analysis, reporting, and trend monitoring."],
  [/score|rating|csat|nps/i, "Numerical rating used to evaluate quality, satisfaction, or model performance."],
  [/priority|severity/i, "Operational urgency indicator used to route and escalate work."],
  [/category|type|channel/i, "Categorical grouping used for segmentation, filtering, and usage analysis."]
];

const promptTemplates = [
  "Which columns contain PII?",
  "Show lineage for the active table",
  "What relationships exist?",
  "Summarize data quality issues",
  "Show data quality rules",
  "Generate SQL starter queries",
  "What changed after refresh?",
  "How should this dataset be used?"
];

const state = {
  sources: [],
  activeSourceId: null,
  activeView: "columns",
  conversationSeeded: false,
  columnSearch: "",
  typeFilter: "all",
  riskFilter: "all",
  piiOnly: false
};

const els = {
  workspaceSummary: document.getElementById("workspaceSummary"),
  sourceCount: document.getElementById("sourceCount"),
  sourceList: document.getElementById("sourceList"),
  tableNameInput: document.getElementById("tableNameInput"),
  fileInput: document.getElementById("fileInput"),
  dataInput: document.getElementById("dataInput"),
  analyzeButton: document.getElementById("analyzeButton"),
  clearButton: document.getElementById("clearButton"),
  ingestStatus: document.getElementById("ingestStatus"),
  loadSampleButton: document.getElementById("loadSampleButton"),
  exportButton: document.getElementById("exportButton"),
  freshnessPill: document.getElementById("freshnessPill"),
  activeTableTitle: document.getElementById("activeTableTitle"),
  ownerInput: document.getElementById("ownerInput"),
  domainSelect: document.getElementById("domainSelect"),
  certifyButton: document.getElementById("certifyButton"),
  qualityScore: document.getElementById("qualityScore"),
  columnSearchInput: document.getElementById("columnSearchInput"),
  typeFilterSelect: document.getElementById("typeFilterSelect"),
  riskFilterSelect: document.getElementById("riskFilterSelect"),
  piiOnlyToggle: document.getElementById("piiOnlyToggle"),
  metadataGrid: document.getElementById("metadataGrid"),
  qualitySummary: document.getElementById("qualitySummary"),
  qualityRuleList: document.getElementById("qualityRuleList"),
  previewTable: document.getElementById("previewTable"),
  lineageCanvas: document.getElementById("lineageCanvas"),
  relationshipList: document.getElementById("relationshipList"),
  usageInsights: document.getElementById("usageInsights"),
  governanceInsights: document.getElementById("governanceInsights"),
  sqlList: document.getElementById("sqlList"),
  updateList: document.getElementById("updateList"),
  promptChips: document.getElementById("promptChips"),
  conversation: document.getElementById("conversation"),
  agentForm: document.getElementById("agentForm"),
  agentInput: document.getElementById("agentInput"),
  metricTables: document.getElementById("metricTables"),
  metricColumns: document.getElementById("metricColumns"),
  metricFlags: document.getElementById("metricFlags")
};

function normalizeName(name) {
  return String(name || "")
    .trim()
    .replace(/[^a-zA-Z0-9_]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .toLowerCase();
}

function titleize(value) {
  return String(value || "")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function parseCsv(raw) {
  const rows = [];
  let current = "";
  let row = [];
  let inQuotes = false;

  for (let index = 0; index < raw.length; index += 1) {
    const char = raw[index];
    const next = raw[index + 1];

    if (char === '"' && inQuotes && next === '"') {
      current += '"';
      index += 1;
    } else if (char === '"') {
      inQuotes = !inQuotes;
    } else if (char === "," && !inQuotes) {
      row.push(current);
      current = "";
    } else if ((char === "\n" || char === "\r") && !inQuotes) {
      if (char === "\r" && next === "\n") index += 1;
      row.push(current);
      if (row.some((cell) => cell.trim() !== "")) rows.push(row);
      row = [];
      current = "";
    } else {
      current += char;
    }
  }

  row.push(current);
  if (row.some((cell) => cell.trim() !== "")) rows.push(row);
  if (rows.length < 2) return { headers: [], records: [] };

  const headers = rows[0].map((header, index) => normalizeName(header) || `column_${index + 1}`);
  const records = rows.slice(1).map((cells) => {
    const record = {};
    headers.forEach((header, index) => {
      record[header] = String(cells[index] ?? "").trim();
    });
    return record;
  });

  return { headers, records };
}

function parseJsonRows(raw) {
  const value = JSON.parse(raw);
  const rows = Array.isArray(value) ? value : value.rows;
  if (!Array.isArray(rows)) {
    throw new Error("JSON must be an array of rows or an object with a rows array.");
  }

  const headers = [...rows.reduce((set, row) => {
    Object.keys(row || {}).forEach((key) => set.add(normalizeName(key)));
    return set;
  }, new Set())];

  const records = rows.map((row) => {
    const record = {};
    headers.forEach((header) => {
      record[header] = row[header] ?? row[Object.keys(row).find((key) => normalizeName(key) === header)] ?? "";
    });
    return record;
  });

  return { headers, records };
}

function parseDataset(raw) {
  const text = raw.trim();
  if (!text) throw new Error("Add CSV or JSON rows before analysis.");
  if (text.startsWith("[") || text.startsWith("{")) return parseJsonRows(text);
  return parseCsv(text);
}

function isBlank(value) {
  return value === null || value === undefined || String(value).trim() === "";
}

function isNumeric(value) {
  return /^-?\d+(\.\d+)?$/.test(String(value).trim());
}

function isDateLike(value) {
  const text = String(value).trim();
  if (!/\d{4}[-/]\d{1,2}[-/]\d{1,2}/.test(text) && !/\d{1,2}[-/]\d{1,2}[-/]\d{2,4}/.test(text)) return false;
  return !Number.isNaN(Date.parse(text));
}

function detectSemanticType(name, values) {
  const joined = values.join(" ").toLowerCase();
  const nonBlank = values.filter((value) => !isBlank(value));
  const numericShare = nonBlank.length ? nonBlank.filter(isNumeric).length / nonBlank.length : 0;
  const dateShare = nonBlank.length ? nonBlank.filter(isDateLike).length / nonBlank.length : 0;
  const emailShare = nonBlank.length ? nonBlank.filter((value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value))).length / nonBlank.length : 0;
  const uniqueCount = new Set(nonBlank.map(String)).size;
  const lowerName = name.toLowerCase();

  if (emailShare > 0.6 || lowerName.includes("email")) return "email";
  if (/phone|mobile/.test(lowerName) || /\+?\d[\d\s().-]{7,}/.test(joined)) return "phone";
  if (dateShare > 0.65 || /date|time|created|updated|timestamp/.test(lowerName)) return "date";
  if (/id$|_id$|^id$/.test(lowerName)) return uniqueCount === nonBlank.length ? "primary key" : "foreign key";
  if (numericShare > 0.85 && /amount|value|cost|price|revenue|total|salary/.test(lowerName)) return "currency";
  if (numericShare > 0.85 && /score|rating|rank|hours|count|qty|quantity|age/.test(lowerName)) return "number";
  if (numericShare > 0.85) return "number";
  if (uniqueCount <= Math.max(12, Math.ceil(nonBlank.length * 0.35))) return "category";
  if (/name|description|comment|note/.test(lowerName)) return "text";
  return "text";
}

function profileColumn(header, records) {
  const values = records.map((record) => record[header]);
  const nonBlank = values.filter((value) => !isBlank(value));
  const uniqueValues = new Set(nonBlank.map((value) => String(value).trim()));
  const semanticType = detectSemanticType(header, values);
  const numericValues = nonBlank.filter(isNumeric).map(Number);
  const nullPct = records.length ? Math.round(((records.length - nonBlank.length) / records.length) * 100) : 0;
  const uniquePct = nonBlank.length ? Math.round((uniqueValues.size / nonBlank.length) * 100) : 0;
  const flags = [];
  const tags = [];

  if (["email", "phone"].includes(semanticType) || /name|address|ssn|pan|aadhaar|passport/i.test(header)) {
    flags.push("PII");
    tags.push("restricted");
  }

  if (semanticType === "primary key") tags.push("identifier");
  if (semanticType === "foreign key") tags.push("join key");
  if (["currency", "number"].includes(semanticType)) tags.push("measure");
  if (semanticType === "category") tags.push("dimension");
  if (nullPct > 20) flags.push("Completeness");
  if (uniquePct < 5 && records.length > 20) flags.push("Low variance");
  if (/status|stage|priority|category|region|channel/.test(header)) tags.push("governed enum");

  const profile = {
    name: header,
    displayName: titleize(header),
    semanticType,
    definition: inferDefinition(header, semanticType),
    sampleValues: [...uniqueValues].slice(0, 4),
    nullPct,
    uniquePct,
    recordCount: records.length,
    distinctCount: uniqueValues.size,
    min: numericValues.length ? Math.min(...numericValues) : null,
    max: numericValues.length ? Math.max(...numericValues) : null,
    flags,
    tags: [...new Set(tags)]
  };

  profile.risk = inferRisk(profile);
  return profile;
}

function inferDefinition(header, semanticType) {
  const matched = definitionHints.find(([pattern]) => pattern.test(header));
  if (matched) return matched[1];

  const display = titleize(header).toLowerCase();
  if (semanticType === "primary key") return `Unique identifier for each ${display.replace(/\bid\b/g, "").trim() || "record"}.`;
  if (semanticType === "foreign key") return `Reference key used to associate this table with related ${display.replace(/\bid\b/g, "").trim() || "records"}.`;
  if (semanticType === "category") return `Controlled categorical value used to group, filter, and compare records by ${display}.`;
  if (semanticType === "number") return `Numeric measure for ${display} used in aggregation, scoring, and reporting.`;
  return `Contextual ${semanticType} attribute describing ${display} for each record.`;
}

function inferRisk(column) {
  if (column.flags.includes("PII")) return "high";
  if (column.flags.length) return "medium";
  if (column.tags.includes("governed enum")) return "medium";
  return "low";
}

function inferDomain(source) {
  const names = source.columns.map((column) => column.name).join(" ");
  if (/payment|amount|revenue|cost|invoice|transaction|salary/.test(names)) return "Finance";
  if (/ticket|priority|resolution|shipment|inventory|warehouse/.test(names)) return "Operations";
  if (/product|sku|catalog|category/.test(names)) return "Product";
  if (/risk|score|claim|fraud|policy/.test(names)) return "Risk";
  return "Customer";
}

function buildCatalog(source) {
  const domain = inferDomain(source);
  return {
    owner: `${domain} Data Steward`,
    domain,
    certified: false,
    status: "Draft"
  };
}

function buildQualityRules(source) {
  const rules = [];

  source.columns.forEach((column) => {
    if (column.semanticType === "primary key") {
      rules.push({
        column: column.name,
        title: "Primary key integrity",
        severity: column.nullPct === 0 && column.uniquePct === 100 ? "low" : "high",
        status: column.nullPct === 0 && column.uniquePct === 100 ? "passing" : "needs attention",
        detail: `${column.name} should be non-null and unique for every record.`
      });
    }

    if (column.nullPct > 0 || ["email", "phone", "foreign key"].includes(column.semanticType)) {
      rules.push({
        column: column.name,
        title: "Completeness monitor",
        severity: column.nullPct > 20 ? "high" : column.nullPct > 0 ? "medium" : "low",
        status: column.nullPct === 0 ? "passing" : "needs attention",
        detail: `${column.name} is ${column.nullPct}% missing; alert when missing values increase.`
      });
    }

    if (column.tags.includes("governed enum")) {
      rules.push({
        column: column.name,
        title: "Allowed value list",
        severity: "medium",
        status: "recommended",
        detail: `Treat ${column.name} as a governed enum. Current values include ${column.sampleValues.join(", ") || "none"}.`
      });
    }

    if (["currency", "number"].includes(column.semanticType)) {
      rules.push({
        column: column.name,
        title: "Numeric range check",
        severity: "medium",
        status: "recommended",
        detail: `Expected range observed from ${column.min ?? "n/a"} to ${column.max ?? "n/a"}. Flag values outside the learned band.`
      });
    }

    if (column.semanticType === "date") {
      rules.push({
        column: column.name,
        title: "Valid date check",
        severity: "medium",
        status: "recommended",
        detail: `${column.name} should parse as a valid date and support freshness monitoring.`
      });
    }

    if (column.flags.includes("PII")) {
      rules.push({
        column: column.name,
        title: "PII masking policy",
        severity: "high",
        status: "required",
        detail: `${column.name} should be masked in previews, exports, and non-production access paths.`
      });
    }
  });

  return rules;
}

function quoteIdentifier(name) {
  return `"${String(name).replaceAll('"', '""')}"`;
}

function buildSqlSuggestions(source) {
  const table = quoteIdentifier(source.name);
  const keyColumn = source.columns.find((column) => column.semanticType === "primary key");
  const dateColumn = source.columns.find((column) => column.semanticType === "date");
  const measureColumn = source.columns.find((column) => ["currency", "number"].includes(column.semanticType));
  const piiColumns = source.columns.filter((column) => column.flags.includes("PII"));
  const missingColumns = source.columns.filter((column) => column.nullPct > 0).slice(0, 4);
  const selectColumns = source.columns.slice(0, 6).map((column) => {
    if (column.flags.includes("PII")) return `'***MASKED***' AS ${quoteIdentifier(column.name)}`;
    return quoteIdentifier(column.name);
  });
  const suggestions = [
    {
      title: "Profile row count",
      body: "Quickly validate source volume after a refresh.",
      sql: `SELECT COUNT(*) AS total_rows\nFROM ${table};`
    },
    {
      title: "Masked preview",
      body: "Share sample records without exposing sensitive fields.",
      sql: `SELECT\n  ${selectColumns.join(",\n  ")}\nFROM ${table}\nLIMIT 25;`
    }
  ];

  if (dateColumn && measureColumn) {
    suggestions.push({
      title: "Trend by date",
      body: "Start a reporting query from the detected date and measure columns.",
      sql: `SELECT\n  ${quoteIdentifier(dateColumn.name)},\n  SUM(${quoteIdentifier(measureColumn.name)}) AS total_${measureColumn.name}\nFROM ${table}\nGROUP BY ${quoteIdentifier(dateColumn.name)}\nORDER BY ${quoteIdentifier(dateColumn.name)};`
    });
  }

  if (missingColumns.length) {
    suggestions.push({
      title: "Missing value monitor",
      body: "Track completeness for columns that already show missing values.",
      sql: `SELECT\n  COUNT(*) AS total_rows,\n  ${missingColumns.map((column) => `SUM(CASE WHEN ${quoteIdentifier(column.name)} IS NULL OR CAST(${quoteIdentifier(column.name)} AS VARCHAR) = '' THEN 1 ELSE 0 END) AS missing_${column.name}`).join(",\n  ")}\nFROM ${table};`
    });
  } else if (keyColumn) {
    suggestions.push({
      title: "Duplicate key check",
      body: "Confirm primary key uniqueness before publishing the table.",
      sql: `SELECT ${quoteIdentifier(keyColumn.name)}, COUNT(*) AS duplicate_count\nFROM ${table}\nGROUP BY ${quoteIdentifier(keyColumn.name)}\nHAVING COUNT(*) > 1;`
    });
  }

  const relationship = source.relationships[0];
  if (relationship) {
    const leftAlias = relationship.fromTable === source.name ? "a" : "b";
    const rightAlias = leftAlias === "a" ? "b" : "a";
    suggestions.push({
      title: "Detected relationship join",
      body: "Use the strongest inferred relationship to start cross-table analysis.",
      sql: `SELECT\n  ${leftAlias}.*,\n  ${rightAlias}.*\nFROM ${quoteIdentifier(relationship.fromTable)} ${leftAlias}\nJOIN ${quoteIdentifier(relationship.toTable)} ${rightAlias}\n  ON ${leftAlias}.${quoteIdentifier(relationship.fromColumn)} = ${rightAlias}.${quoteIdentifier(relationship.toColumn)}\nLIMIT 50;`
    });
  }

  if (piiColumns.length) {
    suggestions.push({
      title: "PII access audit",
      body: "Use this as a starting point for access-review reporting.",
      sql: `SELECT\n  '${source.name}' AS table_name,\n  '${piiColumns.map((column) => column.name).join(", ")}' AS pii_columns,\n  CURRENT_TIMESTAMP AS reviewed_at;`
    });
  }

  return suggestions;
}

function compareSources(previous, next) {
  const previousColumns = new Set(previous.columns.map((column) => column.name));
  const nextColumns = new Set(next.columns.map((column) => column.name));
  const added = [...nextColumns].filter((column) => !previousColumns.has(column));
  const removed = [...previousColumns].filter((column) => !nextColumns.has(column));
  const changedTypes = next.columns
    .filter((column) => {
      const oldColumn = previous.columns.find((candidate) => candidate.name === column.name);
      return oldColumn && oldColumn.semanticType !== column.semanticType;
    })
    .map((column) => {
      const oldColumn = previous.columns.find((candidate) => candidate.name === column.name);
      return `${column.name}: ${oldColumn.semanticType} to ${column.semanticType}`;
    });
  const rowDelta = next.rowCount - previous.rowCount;
  const qualityDelta = next.qualityScore - previous.qualityScore;
  const notes = [];

  if (added.length) notes.push(`Added columns: ${added.join(", ")}`);
  if (removed.length) notes.push(`Removed columns: ${removed.join(", ")}`);
  if (changedTypes.length) notes.push(`Type changes: ${changedTypes.join("; ")}`);
  if (rowDelta !== 0) notes.push(`Row count changed by ${rowDelta > 0 ? "+" : ""}${rowDelta}`);
  if (qualityDelta !== 0) notes.push(`Quality changed by ${qualityDelta > 0 ? "+" : ""}${qualityDelta} points`);
  if (!notes.length) notes.push("No schema, row count, or quality changes detected.");

  return {
    at: new Date(),
    title: `Refresh compared with ${formatTime(previous.updatedAt)}`,
    added,
    removed,
    changedTypes,
    rowDelta,
    qualityDelta,
    notes
  };
}

function buildUsageInsights(source) {
  const columnTypes = source.columns.map((column) => column.semanticType);
  const hasMoney = columnTypes.includes("currency");
  const hasDate = columnTypes.includes("date");
  const hasCustomer = source.columns.some((column) => /customer|client|account/.test(column.name));
  const hasSupport = source.columns.some((column) => /ticket|case|priority|resolution|csat/.test(column.name));
  const insights = [];

  if (hasCustomer) {
    insights.push({
      title: "Customer 360",
      body: "Use as a contributor to customer profile, retention, segmentation, and lifetime activity views."
    });
  }

  if (hasMoney && hasDate) {
    insights.push({
      title: "Revenue trends",
      body: "Aggregate monetary measures by date, channel, status, and geography for reporting."
    });
  }

  if (hasSupport) {
    insights.push({
      title: "Service health",
      body: "Monitor queue pressure, satisfaction, escalation risk, and resolution performance."
    });
  }

  if (source.relationships.length) {
    insights.push({
      title: "Join-ready analytics",
      body: "Detected keys can power cross-table analysis without manual relationship discovery."
    });
  }

  if (!insights.length) {
    insights.push({
      title: "Exploratory profiling",
      body: "Use this source for discovery, column rationalization, and downstream semantic modeling."
    });
  }

  return insights;
}

function buildGovernanceInsights(source) {
  const piiColumns = source.columns.filter((column) => column.flags.includes("PII"));
  const qualityColumns = source.columns.filter((column) => column.flags.some((flag) => flag !== "PII"));
  const enumColumns = source.columns.filter((column) => column.tags.includes("governed enum"));
  const insights = [];

  insights.push({
    title: "Stewardship",
    body: `${source.catalog.owner} owns this ${source.catalog.domain} domain dataset. Certification status: ${source.catalog.status}.`
  });

  if (piiColumns.length) {
    insights.push({
      title: "Access policy",
      body: `Restrict ${piiColumns.map((column) => column.name).join(", ")} and mask values in non-production contexts.`
    });
  }

  if (enumColumns.length) {
    insights.push({
      title: "Reference values",
      body: `Manage allowed values for ${enumColumns.map((column) => column.name).join(", ")} to keep reporting consistent.`
    });
  }

  if (qualityColumns.length) {
    insights.push({
      title: "Quality checks",
      body: `Add monitoring for ${qualityColumns.map((column) => column.name).join(", ")} because profiling found governance signals.`
    });
  }

  insights.push({
    title: "Freshness",
    body: `Last analyzed ${formatTime(source.updatedAt)} from ${source.origin}.`
  });

  return insights;
}

function computeQualityScore(columns) {
  if (!columns.length) return 0;
  const deductions = columns.reduce((total, column) => {
    const nullPenalty = Math.min(28, column.nullPct * 0.7);
    const riskPenalty = column.risk === "high" ? 4 : column.risk === "medium" ? 2 : 0;
    const flagPenalty = column.flags.length * 2;
    return total + nullPenalty + riskPenalty + flagPenalty;
  }, 0);
  return Math.max(52, Math.round(100 - deductions / columns.length));
}

function analyzeSource({ name, raw, origin = "manual input" }) {
  const parsed = parseDataset(raw);
  if (!parsed.headers.length || !parsed.records.length) {
    throw new Error("The dataset needs a header row and at least one data row.");
  }

  const normalizedName = normalizeName(name) || "dataset";
  const columns = parsed.headers.map((header) => profileColumn(header, parsed.records));

  const source = {
    id: `${normalizedName}-${Date.now()}-${Math.random().toString(16).slice(2)}`,
    name: normalizedName,
    displayName: titleize(normalizedName),
    origin,
    raw,
    headers: parsed.headers,
    records: parsed.records,
    rowCount: parsed.records.length,
    columns,
    updatedAt: new Date(),
    catalog: null,
    relationships: [],
    qualityScore: computeQualityScore(columns),
    qualityRules: [],
    usageInsights: [],
    governanceInsights: [],
    sqlSuggestions: [],
    changeLog: []
  };

  source.catalog = buildCatalog(source);
  source.qualityRules = buildQualityRules(source);
  return source;
}

function rebuildWorkspaceMetadata() {
  const relationships = detectRelationships(state.sources);
  state.sources.forEach((source) => {
    source.relationships = relationships.filter(
      (relationship) => relationship.fromTable === source.name || relationship.toTable === source.name
    );
    source.qualityScore = computeQualityScore(source.columns);
    source.qualityRules = buildQualityRules(source);
    source.usageInsights = buildUsageInsights(source);
    source.governanceInsights = buildGovernanceInsights(source);
    source.sqlSuggestions = buildSqlSuggestions(source);
  });
}

function detectRelationships(sources) {
  const relationships = [];

  sources.forEach((fromSource) => {
    fromSource.columns.forEach((fromColumn) => {
      if (!/id$|_id$/.test(fromColumn.name) || fromColumn.semanticType === "primary key") return;

      sources.forEach((toSource) => {
        if (fromSource.id === toSource.id) return;

        toSource.columns.forEach((toColumn) => {
          const sameName = fromColumn.name === toColumn.name;
          const tableIdName = `${toSource.name.replace(/s$/, "")}_id`;
          const targetPrimary = toColumn.semanticType === "primary key";
          const nameMatchesTable = fromColumn.name === tableIdName || sameName;

          if (!targetPrimary || (!nameMatchesTable && !sameName)) return;

          const fromValues = new Set(fromSource.records.map((row) => String(row[fromColumn.name]).trim()).filter(Boolean));
          const toValues = new Set(toSource.records.map((row) => String(row[toColumn.name]).trim()).filter(Boolean));
          const overlap = [...fromValues].filter((value) => toValues.has(value)).length;
          const confidence = fromValues.size ? Math.round((overlap / fromValues.size) * 100) : 0;

          if (confidence >= 40 || nameMatchesTable) {
            relationships.push({
              fromTable: fromSource.name,
              fromColumn: fromColumn.name,
              toTable: toSource.name,
              toColumn: toColumn.name,
              confidence: Math.max(confidence, 72),
              description: `${fromSource.name}.${fromColumn.name} maps to ${toSource.name}.${toColumn.name}.`
            });
          }
        });
      });
    });
  });

  return relationships
    .filter((relationship, index, list) => {
      const key = `${relationship.fromTable}.${relationship.fromColumn}->${relationship.toTable}.${relationship.toColumn}`;
      return list.findIndex((candidate) => `${candidate.fromTable}.${candidate.fromColumn}->${candidate.toTable}.${candidate.toColumn}` === key) === index;
    })
    .sort((a, b) => b.confidence - a.confidence);
}

function upsertSource(source) {
  const existingIndex = state.sources.findIndex((item) => item.name === source.name);
  if (existingIndex >= 0) {
    const previous = state.sources[existingIndex];
    source.id = state.sources[existingIndex].id;
    source.catalog = previous.catalog || source.catalog;
    source.changeLog = [compareSources(previous, source), ...(previous.changeLog || [])].slice(0, 8);
    state.sources[existingIndex] = source;
  } else {
    source.changeLog = [{
      at: new Date(),
      title: "Initial analysis",
      added: source.columns.map((column) => column.name),
      removed: [],
      changedTypes: [],
      rowDelta: source.rowCount,
      qualityDelta: source.qualityScore,
      notes: [`Created dictionary with ${source.columns.length} columns and ${source.rowCount} rows.`]
    }];
    state.sources.push(source);
  }
  state.activeSourceId = source.id;
  rebuildWorkspaceMetadata();
  render();
}

function getActiveSource() {
  return state.sources.find((source) => source.id === state.activeSourceId) || state.sources[0] || null;
}

function render() {
  renderSources();
  renderDictionary();
  renderMetrics();
  seedConversation();
}

function renderSources() {
  els.sourceCount.textContent = state.sources.length;
  els.sourceList.innerHTML = "";

  if (!state.sources.length) {
    els.sourceList.innerHTML = `<div class="empty-state">Load or paste a dataset to generate the first dictionary.</div>`;
    els.workspaceSummary.textContent = "No dataset loaded";
    return;
  }

  const totalColumns = state.sources.reduce((total, source) => total + source.columns.length, 0);
  const totalRows = state.sources.reduce((total, source) => total + source.rowCount, 0);
  els.workspaceSummary.textContent = `${state.sources.length} tables, ${totalColumns} columns, ${totalRows} profiled rows`;

  state.sources.forEach((source) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `source-item ${source.id === state.activeSourceId ? "is-active" : ""}`;
    button.innerHTML = `
      <strong>${escapeHtml(source.displayName)}</strong>
      <span>${source.rowCount} rows / ${source.columns.length} columns / ${source.qualityScore}% quality</span>
    `;
    button.addEventListener("click", () => {
      state.activeSourceId = source.id;
      render();
    });
    els.sourceList.appendChild(button);
  });
}

function renderDictionary() {
  const source = getActiveSource();
  document.querySelectorAll(".segment").forEach((button) => {
    const active = button.dataset.view === state.activeView;
    button.classList.toggle("is-active", active);
    button.setAttribute("aria-selected", String(active));
  });

  document.querySelectorAll(".view-pane").forEach((pane) => {
    pane.classList.toggle("is-visible", pane.id === `${state.activeView}View`);
  });

  if (!source) {
    els.activeTableTitle.textContent = "No table selected";
    els.freshnessPill.textContent = "Waiting for data";
    els.qualityScore.innerHTML = `<span>--</span><small>Quality</small>`;
    els.metadataGrid.innerHTML = `<div class="empty-state">No metadata available yet.</div>`;
    els.qualitySummary.innerHTML = "";
    els.qualityRuleList.innerHTML = `<div class="empty-state">No quality rules available yet.</div>`;
    els.previewTable.innerHTML = `<div class="empty-state">No preview available yet.</div>`;
    els.lineageCanvas.innerHTML = `<div class="empty-state">No lineage available yet.</div>`;
    els.relationshipList.innerHTML = `<div class="empty-state">No relationships available yet.</div>`;
    els.usageInsights.innerHTML = "";
    els.governanceInsights.innerHTML = "";
    els.sqlList.innerHTML = `<div class="empty-state">No SQL suggestions available yet.</div>`;
    els.updateList.innerHTML = `<div class="empty-state">No updates available yet.</div>`;
    return;
  }

  els.activeTableTitle.textContent = source.displayName;
  els.freshnessPill.textContent = `Updated ${formatTime(source.updatedAt)}`;
  els.qualityScore.innerHTML = `<span>${source.qualityScore}%</span><small>Quality</small>`;
  syncCatalogControls(source);
  renderColumnFilters(source);
  renderColumns(source);
  renderQuality(source);
  renderPreview(source);
  renderLineage(source);
  renderRelationships(source);
  renderInsights(source);
  renderSql(source);
  renderUpdates(source);
}

function syncCatalogControls(source) {
  if (document.activeElement !== els.ownerInput) {
    els.ownerInput.value = source.catalog.owner;
  }
  els.domainSelect.value = source.catalog.domain;
  els.certifyButton.textContent = source.catalog.certified ? "Certified" : "Certify";
  els.certifyButton.classList.toggle("is-certified", source.catalog.certified);
}

function renderColumnFilters(source) {
  const types = [...new Set(source.columns.map((column) => column.semanticType))].sort();
  const current = state.typeFilter;
  els.typeFilterSelect.innerHTML = [
    `<option value="all">All</option>`,
    ...types.map((type) => `<option value="${escapeHtml(type)}">${escapeHtml(titleize(type))}</option>`)
  ].join("");
  els.typeFilterSelect.value = types.includes(current) ? current : "all";
  state.typeFilter = els.typeFilterSelect.value;
  els.riskFilterSelect.value = state.riskFilter;
  els.piiOnlyToggle.checked = state.piiOnly;
  if (document.activeElement !== els.columnSearchInput) {
    els.columnSearchInput.value = state.columnSearch;
  }
}

function getFilteredColumns(source) {
  const query = state.columnSearch.trim().toLowerCase();
  return source.columns.filter((column) => {
    const haystack = [
      column.name,
      column.displayName,
      column.semanticType,
      column.definition,
      column.risk,
      ...column.tags,
      ...column.flags,
      ...column.sampleValues
    ].join(" ").toLowerCase();
    const matchesSearch = !query || haystack.includes(query);
    const matchesType = state.typeFilter === "all" || column.semanticType === state.typeFilter;
    const matchesRisk = state.riskFilter === "all" || column.risk === state.riskFilter;
    const matchesPii = !state.piiOnly || column.flags.includes("PII");
    return matchesSearch && matchesType && matchesRisk && matchesPii;
  });
}

function renderColumns(source) {
  if (!source) {
    els.metadataGrid.innerHTML = `<div class="empty-state">No metadata available yet.</div>`;
    return;
  }

  const columns = getFilteredColumns(source);
  if (!columns.length) {
    els.metadataGrid.innerHTML = `<div class="empty-state">No columns match the current filters.</div>`;
    return;
  }

  els.metadataGrid.innerHTML = columns
    .map((column) => `
      <article class="column-card">
        <div class="column-card-header">
          <div>
            <h3>${escapeHtml(column.name)}</h3>
            <span class="type-pill">${escapeHtml(column.semanticType)}</span>
          </div>
          <span class="risk-pill ${column.risk === "high" ? "high" : ""}">${column.risk} risk</span>
        </div>
        <p class="definition">${escapeHtml(column.definition)}</p>
        <div class="attribute-row">
          <div><strong>${column.nullPct}%</strong><span>Nulls</span></div>
          <div><strong>${column.uniquePct}%</strong><span>Unique</span></div>
          <div><strong>${column.distinctCount}</strong><span>Values</span></div>
        </div>
        <div class="tag-row">
          ${[...column.tags, ...column.flags].map((tag) => `<span class="tag">${escapeHtml(tag)}</span>`).join("") || `<span class="tag">standard</span>`}
        </div>
        <div class="sample-row">
          <span>Sample values</span>
          <strong>${escapeHtml(column.sampleValues.join(", ") || "No populated values")}</strong>
        </div>
      </article>
    `)
    .join("");
}

function renderQuality(source) {
  const highRules = source.qualityRules.filter((rule) => rule.severity === "high").length;
  const mediumRules = source.qualityRules.filter((rule) => rule.severity === "medium").length;
  const passingRules = source.qualityRules.filter((rule) => rule.status === "passing").length;
  els.qualitySummary.innerHTML = `
    <div class="summary-tile"><strong>${source.qualityScore}%</strong><span>Quality score</span></div>
    <div class="summary-tile"><strong>${source.qualityRules.length}</strong><span>Total rules</span></div>
    <div class="summary-tile"><strong>${highRules}</strong><span>High priority</span></div>
    <div class="summary-tile"><strong>${mediumRules}</strong><span>Medium priority</span></div>
    <div class="summary-tile"><strong>${passingRules}</strong><span>Passing checks</span></div>
  `;

  if (!source.qualityRules.length) {
    els.qualityRuleList.innerHTML = `<div class="empty-state">No quality rules generated for this dataset yet.</div>`;
    return;
  }

  els.qualityRuleList.innerHTML = source.qualityRules
    .map((rule) => `
      <article class="rule-card">
        <div class="rule-card-header">
          <div>
            <strong>${escapeHtml(rule.title)}</strong>
            <p>${escapeHtml(rule.column)} / ${escapeHtml(rule.status)}</p>
          </div>
          <span class="rule-severity ${rule.severity}">${escapeHtml(rule.severity)}</span>
        </div>
        <p>${escapeHtml(rule.detail)}</p>
      </article>
    `)
    .join("");
}

function maskValue(value, column) {
  const text = String(value ?? "");
  if (!column.flags.includes("PII")) return text;
  if (!text) return "";
  if (column.semanticType === "email") {
    const [user, domain] = text.split("@");
    return `${user?.slice(0, 1) || "*"}***@${domain || "masked"}`;
  }
  if (column.semanticType === "phone") return "***-***-" + text.slice(-4);
  return text.length <= 2 ? "**" : `${text.slice(0, 1)}***${text.slice(-1)}`;
}

function renderPreview(source) {
  const rows = source.records.slice(0, 10);
  if (!rows.length) {
    els.previewTable.innerHTML = `<div class="empty-state">No rows available for preview.</div>`;
    return;
  }

  els.previewTable.innerHTML = `
    <table class="preview-table">
      <thead>
        <tr>${source.columns.map((column) => `<th>${escapeHtml(column.name)}</th>`).join("")}</tr>
      </thead>
      <tbody>
        ${rows.map((row) => `
          <tr>
            ${source.columns.map((column) => `<td>${escapeHtml(maskValue(row[column.name], column))}</td>`).join("")}
          </tr>
        `).join("")}
      </tbody>
    </table>
  `;
}

function renderLineage(source) {
  const width = 860;
  const height = 430;
  const nodes = [
    { x: 40, y: 170, w: 150, h: 70, title: source.origin, subtitle: "Source" },
    { x: 255, y: 92, w: 160, h: 70, title: "Profiler", subtitle: `${source.rowCount} rows scanned` },
    { x: 255, y: 250, w: 160, h: 70, title: "Semantic Agent", subtitle: `${source.columns.length} columns inferred` },
    { x: 505, y: 92, w: 170, h: 70, title: source.displayName, subtitle: "Dictionary table" },
    { x: 505, y: 250, w: 170, h: 70, title: "Governance", subtitle: `${source.columns.filter((column) => column.flags.length).length} flagged fields` },
    { x: 720, y: 170, w: 110, h: 70, title: "Users", subtitle: "NL queries" }
  ];

  const links = [
    [0, 1],
    [0, 2],
    [1, 3],
    [2, 3],
    [2, 4],
    [3, 5],
    [4, 5]
  ];

  els.lineageCanvas.innerHTML = `
    <svg class="lineage-svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="Lineage graph for ${escapeHtml(source.displayName)}">
      <defs>
        <marker id="arrow" markerWidth="10" markerHeight="10" refX="6" refY="3" orient="auto" markerUnits="strokeWidth">
          <path d="M0,0 L0,6 L7,3 z" fill="#167f7b"></path>
        </marker>
      </defs>
      ${links.map(([from, to]) => {
        const a = nodes[from];
        const b = nodes[to];
        const startX = a.x + a.w;
        const startY = a.y + a.h / 2;
        const endX = b.x;
        const endY = b.y + b.h / 2;
        const midX = (startX + endX) / 2;
        return `<path class="lineage-link" marker-end="url(#arrow)" d="M${startX} ${startY} C${midX} ${startY}, ${midX} ${endY}, ${endX - 7} ${endY}"></path>`;
      }).join("")}
      ${nodes.map((node) => `
        <g class="lineage-node">
          <rect x="${node.x}" y="${node.y}" width="${node.w}" height="${node.h}" rx="8"></rect>
          <text x="${node.x + 14}" y="${node.y + 30}">${escapeSvgText(node.title)}</text>
          <text class="node-subtitle" x="${node.x + 14}" y="${node.y + 50}">${escapeSvgText(node.subtitle)}</text>
        </g>
      `).join("")}
    </svg>
  `;
}

function escapeSvgText(value) {
  return String(value).replace(/[&<>]/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[char]);
}

function renderRelationships(source) {
  if (!source.relationships.length) {
    els.relationshipList.innerHTML = `<div class="empty-state">No cross-table relationships detected for this source.</div>`;
    return;
  }

  els.relationshipList.innerHTML = source.relationships
    .map((relationship) => `
      <article class="relationship-card">
        <strong>${escapeHtml(relationship.fromTable)}.${escapeHtml(relationship.fromColumn)} -> ${escapeHtml(relationship.toTable)}.${escapeHtml(relationship.toColumn)}</strong>
        <p>${escapeHtml(relationship.description)}</p>
        <div class="confidence-bar" aria-label="${relationship.confidence}% confidence">
          <span style="width: ${relationship.confidence}%"></span>
        </div>
      </article>
    `)
    .join("");
}

function renderInsights(source) {
  els.usageInsights.innerHTML = source.usageInsights
    .map((insight) => `
      <article class="insight-item">
        <strong>${escapeHtml(insight.title)}</strong>
        <p>${escapeHtml(insight.body)}</p>
      </article>
    `)
    .join("");

  els.governanceInsights.innerHTML = source.governanceInsights
    .map((insight) => `
      <article class="insight-item">
        <strong>${escapeHtml(insight.title)}</strong>
        <p>${escapeHtml(insight.body)}</p>
      </article>
    `)
    .join("");
}

function renderSql(source) {
  if (!source.sqlSuggestions.length) {
    els.sqlList.innerHTML = `<div class="empty-state">No SQL suggestions available yet.</div>`;
    return;
  }

  els.sqlList.innerHTML = source.sqlSuggestions
    .map((suggestion) => `
      <article class="sql-card">
        <strong>${escapeHtml(suggestion.title)}</strong>
        <p>${escapeHtml(suggestion.body)}</p>
        <pre><code>${escapeHtml(suggestion.sql)}</code></pre>
      </article>
    `)
    .join("");
}

function renderUpdates(source) {
  if (!source.changeLog.length) {
    els.updateList.innerHTML = `<div class="empty-state">No refresh history yet. Re-analyze a table with the same name to compare changes.</div>`;
    return;
  }

  els.updateList.innerHTML = source.changeLog
    .map((entry) => `
      <article class="update-card">
        <div class="update-card-header">
          <div>
            <strong>${escapeHtml(entry.title)}</strong>
            <p>${escapeHtml(formatTime(entry.at))}</p>
          </div>
          ${source.catalog.certified ? `<span class="certified-pill">Certified</span>` : `<span class="rule-severity medium">Draft</span>`}
        </div>
        <ul>
          ${entry.notes.map((note) => `<li>${escapeHtml(note)}</li>`).join("")}
        </ul>
      </article>
    `)
    .join("");
}

function renderMetrics() {
  const columns = state.sources.flatMap((source) => source.columns);
  const flags = columns.reduce((total, column) => total + column.flags.length, 0);
  els.metricTables.textContent = state.sources.length;
  els.metricColumns.textContent = columns.length;
  els.metricFlags.textContent = flags;
}

function seedConversation() {
  if (state.conversationSeeded) return;
  state.conversationSeeded = true;
  els.promptChips.innerHTML = promptTemplates
    .map((prompt) => `<button class="prompt-chip" type="button">${escapeHtml(prompt)}</button>`)
    .join("");
  els.promptChips.querySelectorAll("button").forEach((button) => {
    button.addEventListener("click", () => {
      els.agentInput.value = button.textContent;
      askAgent(button.textContent);
    });
  });
  addMessage("agent", "Load a dataset and ask me about definitions, quality, lineage, relationships, PII, or usage.");
}

function addMessage(role, text) {
  const node = document.createElement("div");
  node.className = `message ${role}`;
  node.innerHTML = role === "agent" ? `<strong>Dictionary Agent</strong>${escapeHtml(text)}` : escapeHtml(text);
  els.conversation.appendChild(node);
  els.conversation.scrollTop = els.conversation.scrollHeight;
}

function askAgent(question) {
  const trimmed = question.trim();
  if (!trimmed) return;
  addMessage("user", trimmed);
  const answer = generateAgentAnswer(trimmed);
  window.setTimeout(() => addMessage("agent", answer), 180);
  els.agentInput.value = "";
}

function generateAgentAnswer(question) {
  const source = getActiveSource();
  if (!source) return "No dataset is loaded yet. Add CSV, JSON rows, or the sample workspace first.";

  const q = question.toLowerCase();
  const allRelationships = detectRelationships(state.sources);
  const piiColumns = source.columns.filter((column) => column.flags.includes("PII"));
  const qualityColumns = source.columns.filter((column) => column.flags.length || column.nullPct > 0);
  const highRules = source.qualityRules.filter((rule) => rule.severity === "high");

  const mentionedColumn = source.columns.find((column) => q.includes(column.name.toLowerCase()) || q.includes(column.displayName.toLowerCase()));
  if (/definition|define|what is|meaning/.test(q) && mentionedColumn) {
    return `${mentionedColumn.name}: ${mentionedColumn.definition} Type is ${mentionedColumn.semanticType}; risk is ${mentionedColumn.risk}; sample values include ${mentionedColumn.sampleValues.join(", ") || "none"}.`;
  }

  if (/pii|sensitive|restricted|privacy/.test(q)) {
    if (!piiColumns.length) return `${source.displayName} has no obvious PII from the current profile.`;
    return `PII candidates in ${source.displayName}: ${piiColumns.map((column) => `${column.name} (${column.semanticType})`).join(", ")}. Apply masking, role-based access, and non-production redaction.`;
  }

  if (/lineage|source|fresh|updated|where.*from/.test(q)) {
    return `${source.displayName} came from ${source.origin}, was last analyzed ${formatTime(source.updatedAt)}, then passed through profiling, semantic inference, relationship detection, governance checks, and the query layer.`;
  }

  if (/relationship|join|connect|foreign|key/.test(q)) {
    const relevant = allRelationships.filter((relationship) => relationship.fromTable === source.name || relationship.toTable === source.name);
    if (!relevant.length) return `No high-confidence relationships are detected for ${source.displayName}. Look for shared *_id columns or load related tables.`;
    return relevant.map((relationship) => `${relationship.fromTable}.${relationship.fromColumn} -> ${relationship.toTable}.${relationship.toColumn} (${relationship.confidence}% confidence)`).join(" ");
  }

  if (/quality|null|missing|complete|issue|flag/.test(q) && !/rule|test|validation|monitor|check/.test(q)) {
    if (!qualityColumns.length) return `${source.displayName} has a ${source.qualityScore}% quality score and no obvious quality flags.`;
    return `${source.displayName} quality is ${source.qualityScore}%. Watch ${qualityColumns.map((column) => `${column.name}: ${column.flags.join("/") || `${column.nullPct}% nulls`}`).join("; ")}.`;
  }

  if (/rule|test|validation|monitor|check/.test(q)) {
    if (!source.qualityRules.length) return `No quality rules are generated for ${source.displayName} yet.`;
    return `${source.displayName} has ${source.qualityRules.length} quality rules. High-priority rules: ${highRules.map((rule) => `${rule.column} (${rule.title})`).join(", ") || "none"}.`;
  }

  if (/sql|query|select|join example/.test(q)) {
    return source.sqlSuggestions.map((suggestion) => `${suggestion.title}: ${suggestion.sql.replace(/\s+/g, " ").trim()}`).join(" ");
  }

  if (/change|changed|refresh|history|update/.test(q)) {
    const latest = source.changeLog[0];
    if (!latest) return `${source.displayName} has no refresh history yet. Re-analyze a table with the same name to compare changes.`;
    return `${latest.title}: ${latest.notes.join(" ")}`;
  }

  if (/owner|domain|certif|steward|catalog/.test(q)) {
    return `${source.displayName} belongs to the ${source.catalog.domain} domain. Owner: ${source.catalog.owner}. Status: ${source.catalog.status}.`;
  }

  if (/preview|sample|mask|masked/.test(q)) {
    const maskedColumns = source.columns.filter((column) => column.flags.includes("PII")).map((column) => column.name);
    return `The Preview tab shows up to 10 rows and masks sensitive fields. Masked columns in ${source.displayName}: ${maskedColumns.join(", ") || "none"}.`;
  }

  if (/usage|use|insight|report|analytics|dashboard/.test(q)) {
    return source.usageInsights.map((insight) => `${insight.title}: ${insight.body}`).join(" ");
  }

  if (/governance|policy|control|owner|standard/.test(q)) {
    return source.governanceInsights.map((insight) => `${insight.title}: ${insight.body}`).join(" ");
  }

  if (/column|field|schema|dictionary/.test(q)) {
    return `${source.displayName} has ${source.columns.length} columns: ${source.columns.map((column) => `${column.name} (${column.semanticType})`).join(", ")}.`;
  }

  return `${source.displayName} contains ${source.rowCount} profiled rows, ${source.columns.length} columns, ${source.relationships.length} related links, and a ${source.qualityScore}% quality score. Ask for PII, lineage, relationships, quality, usage, or a specific column definition.`;
}

function formatTime(date) {
  return new Intl.DateTimeFormat(undefined, {
    hour: "2-digit",
    minute: "2-digit",
    month: "short",
    day: "numeric"
  }).format(date);
}

function exportMetadata() {
  const payload = {
    generatedAt: new Date().toISOString(),
    sources: state.sources.map((source) => ({
      name: source.name,
      origin: source.origin,
      rowCount: source.rowCount,
      qualityScore: source.qualityScore,
      catalog: source.catalog,
      columns: source.columns,
      qualityRules: source.qualityRules,
      relationships: source.relationships,
      usageInsights: source.usageInsights,
      governanceInsights: source.governanceInsights,
      sqlSuggestions: source.sqlSuggestions,
      changeLog: source.changeLog
    }))
  };

  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = "intelligent-data-dictionary.json";
  anchor.click();
  URL.revokeObjectURL(url);
}

function loadSamples() {
  state.sources = sampleWorkspace.map((sample) => analyzeSource({ ...sample, origin: "sample workspace" }));
  state.sources.forEach((source) => {
    source.catalog.certified = source.name === "customers";
    source.catalog.status = source.catalog.certified ? "Certified" : "Draft";
    source.changeLog = [{
      at: new Date(),
      title: "Sample workspace loaded",
      added: source.columns.map((column) => column.name),
      removed: [],
      changedTypes: [],
      rowDelta: source.rowCount,
      qualityDelta: source.qualityScore,
      notes: [`Loaded ${source.displayName} with ${source.columns.length} columns and ${source.rowCount} sample rows.`]
    }];
  });
  state.activeSourceId = state.sources[0]?.id || null;
  rebuildWorkspaceMetadata();
  els.ingestStatus.textContent = "Sample workspace loaded.";
  render();
}

function analyzeDraft() {
  try {
    const source = analyzeSource({
      name: els.tableNameInput.value,
      raw: els.dataInput.value,
      origin: els.fileInput.files[0]?.name || "manual input"
    });
    upsertSource(source);
    els.ingestStatus.textContent = `${source.displayName} analyzed.`;
  } catch (error) {
    els.ingestStatus.textContent = error.message;
  }
}

function clearDraft() {
  els.dataInput.value = "";
  els.fileInput.value = "";
  els.ingestStatus.textContent = "Draft cleared.";
}

document.querySelectorAll(".segment").forEach((button) => {
  button.addEventListener("click", () => {
    state.activeView = button.dataset.view;
    renderDictionary();
  });
});

els.loadSampleButton.addEventListener("click", loadSamples);
els.exportButton.addEventListener("click", exportMetadata);
els.analyzeButton.addEventListener("click", analyzeDraft);
els.clearButton.addEventListener("click", clearDraft);
els.columnSearchInput.addEventListener("input", () => {
  state.columnSearch = els.columnSearchInput.value;
  renderColumns(getActiveSource());
});
els.typeFilterSelect.addEventListener("change", () => {
  state.typeFilter = els.typeFilterSelect.value;
  renderColumns(getActiveSource());
});
els.riskFilterSelect.addEventListener("change", () => {
  state.riskFilter = els.riskFilterSelect.value;
  renderColumns(getActiveSource());
});
els.piiOnlyToggle.addEventListener("change", () => {
  state.piiOnly = els.piiOnlyToggle.checked;
  renderColumns(getActiveSource());
});
els.ownerInput.addEventListener("input", () => {
  const source = getActiveSource();
  if (!source) return;
  source.catalog.owner = els.ownerInput.value.trim() || "Unassigned";
  source.governanceInsights = buildGovernanceInsights(source);
  renderInsights(source);
});
els.domainSelect.addEventListener("change", () => {
  const source = getActiveSource();
  if (!source) return;
  source.catalog.domain = els.domainSelect.value;
  source.governanceInsights = buildGovernanceInsights(source);
  renderInsights(source);
});
els.certifyButton.addEventListener("click", () => {
  const source = getActiveSource();
  if (!source) return;
  source.catalog.certified = !source.catalog.certified;
  source.catalog.status = source.catalog.certified ? "Certified" : "Draft";
  source.changeLog.unshift({
    at: new Date(),
    title: source.catalog.certified ? "Dataset certified" : "Certification removed",
    added: [],
    removed: [],
    changedTypes: [],
    rowDelta: 0,
    qualityDelta: 0,
    notes: [`${source.displayName} status is now ${source.catalog.status}.`]
  });
  source.changeLog = source.changeLog.slice(0, 8);
  source.governanceInsights = buildGovernanceInsights(source);
  renderDictionary();
});
els.agentForm.addEventListener("submit", (event) => {
  event.preventDefault();
  askAgent(els.agentInput.value);
});

els.fileInput.addEventListener("change", async () => {
  const file = els.fileInput.files[0];
  if (!file) return;
  els.tableNameInput.value = normalizeName(file.name.replace(/\.[^.]+$/, "")) || "uploaded_table";
  els.dataInput.value = await file.text();
  els.ingestStatus.textContent = `${file.name} ready to analyze.`;
});

let draftTimer = null;
els.dataInput.addEventListener("input", () => {
  window.clearTimeout(draftTimer);
  draftTimer = window.setTimeout(() => {
    if (els.dataInput.value.trim().split(/\r?\n/).length > 2) {
      els.ingestStatus.textContent = "Draft changed. Analyze to refresh metadata.";
    }
  }, 400);
});

render();

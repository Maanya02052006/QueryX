import type { SafetyMode, SqlStatementKind } from "@/types";

/**
 * Strip leading SQL comments and whitespace to identify the statement verb cleanly.
 */
function stripCommentsAndLeadingSpace(sql: string): string {
  let cleaned = sql.trim();
  while (true) {
    if (cleaned.startsWith("--") || cleaned.startsWith("#")) {
      const newlineIdx = cleaned.indexOf("\n");
      cleaned = newlineIdx === -1 ? "" : cleaned.slice(newlineIdx + 1).trim();
    } else if (cleaned.startsWith("/*")) {
      const endIdx = cleaned.indexOf("*/");
      cleaned = endIdx === -1 ? "" : cleaned.slice(endIdx + 2).trim();
    } else {
      break;
    }
  }
  return cleaned;
}

/**
 * Replace quoted string literals and comments with spaces so keyword checks
 * (like WHERE or DELETE) never false-match inside string values.
 */
function stripStringsAndComments(sql: string): string {
  let out = "";
  let inSingle = false;
  let inDouble = false;
  let inLineComment = false;
  let inBlockComment = false;

  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    const next = sql[i + 1];

    if (inLineComment) {
      if (ch === "\n") {
        inLineComment = false;
        out += "\n";
      }
      continue;
    }

    if (inBlockComment) {
      if (ch === "*" && next === "/") {
        inBlockComment = false;
        i++;
        out += " ";
      }
      continue;
    }

    if (!inSingle && !inDouble) {
      if ((ch === "-" && next === "-") || ch === "#") {
        inLineComment = true;
        out += " ";
        continue;
      }
      if (ch === "/" && next === "*") {
        inBlockComment = true;
        i++;
        out += " ";
        continue;
      }
    }

    if (inSingle) {
      if (ch === "\\") {
        i++;
      } else if (ch === "'") {
        if (next === "'") {
          i++;
        } else {
          inSingle = false;
          out += " ";
        }
      }
      continue;
    }

    if (inDouble) {
      if (ch === "\\") {
        i++;
      } else if (ch === '"') {
        if (next === '"') {
          i++;
        } else {
          inDouble = false;
          out += " ";
        }
      }
      continue;
    }

    if (ch === "'") {
      inSingle = true;
      out += " ";
      continue;
    }
    if (ch === '"') {
      inDouble = true;
      out += " ";
      continue;
    }

    out += ch;
  }

  return out;
}

/**
 * Extract target database name from `USE db` or `CREATE/DROP DATABASE [IF NOT EXISTS] db`.
 */
export function extractTargetDatabase(sql: string): {
  action: "use" | "create" | "drop" | null;
  database: string | null;
} {
  const cleaned = stripCommentsAndLeadingSpace(sql);
  const ident = "(?:`([^`]+)`|([A-Za-z0-9_$-]+))";

  const useMatch = cleaned.match(new RegExp(`^USE\\s+${ident}\\s*;?$`, "i"));
  if (useMatch) {
    return { action: "use", database: useMatch[1] ?? useMatch[2] ?? null };
  }

  const createDbMatch = cleaned.match(
    new RegExp(
      `^CREATE\\s+(?:DATABASE|SCHEMA)\\s+(?:IF\\s+NOT\\s+EXISTS\\s+)?${ident}`,
      "i"
    )
  );
  if (createDbMatch) {
    return {
      action: "create",
      database: createDbMatch[1] ?? createDbMatch[2] ?? null,
    };
  }

  const dropDbMatch = cleaned.match(
    new RegExp(
      `^DROP\\s+(?:DATABASE|SCHEMA)\\s+(?:IF\\s+EXISTS\\s+)?${ident}`,
      "i"
    )
  );
  if (dropDbMatch) {
    return {
      action: "drop",
      database: dropDbMatch[1] ?? dropDbMatch[2] ?? null,
    };
  }

  return { action: null, database: null };
}

export interface SqlClassification {
  kind: SqlStatementKind;
  isDestructive: boolean;
  destructiveReason?: string;
}

export function classifySqlStatement(sql: string): SqlClassification {
  const cleaned = stripCommentsAndLeadingSpace(sql);
  const stripped = stripStringsAndComments(cleaned);
  const upper = stripped.trim().toUpperCase();

  // CTEs can precede SELECT, UPDATE, or DELETE in MySQL 8+
  if (/^WITH\b/.test(upper)) {
    if (/\bDELETE\b/.test(upper)) {
      const hasWhere = /\bWHERE\b/.test(upper);
      return {
        kind: "dml_delete",
        isDestructive: true,
        destructiveReason: hasWhere
          ? "Deletes matching rows using a CTE."
          : "DELETE without a WHERE clause removes every row.",
      };
    }
    if (/\bUPDATE\b/.test(upper)) {
      const hasWhere = /\bWHERE\b/.test(upper);
      return {
        kind: hasWhere ? "dml_update" : "destructive",
        isDestructive: !hasWhere,
        destructiveReason: hasWhere
          ? undefined
          : "UPDATE without a WHERE clause affects every row.",
      };
    }
    return { kind: "read", isDestructive: false };
  }

  // Read-only statements
  if (/^(SELECT|SHOW|DESCRIBE|DESC|EXPLAIN)\b/.test(upper)) {
    return { kind: "read", isDestructive: false };
  }

  // USE database
  if (/^USE\b/.test(upper)) {
    return { kind: "ddl_use", isDestructive: false };
  }

  // CREATE DATABASE / SCHEMA
  if (/^CREATE\s+(DATABASE|SCHEMA)\b/.test(upper)) {
    return { kind: "ddl_database", isDestructive: false };
  }

  // DROP / TRUNCATE
  if (/^DROP\s+(DATABASE|SCHEMA)\b/.test(upper)) {
    return {
      kind: "destructive",
      isDestructive: true,
      destructiveReason: "Drops an entire database permanently.",
    };
  }
  if (/^DROP\s+TABLE\b/.test(upper)) {
    return {
      kind: "destructive",
      isDestructive: true,
      destructiveReason: "Drops a table and all its data permanently.",
    };
  }
  if (/^DROP\b/.test(upper)) {
    return {
      kind: "destructive",
      isDestructive: true,
      destructiveReason: "Drops a database object permanently.",
    };
  }
  if (/^TRUNCATE\b/.test(upper)) {
    return {
      kind: "destructive",
      isDestructive: true,
      destructiveReason: "Removes all rows from the table.",
    };
  }

  // CREATE TABLE / VIEW / INDEX
  if (/^CREATE\b/.test(upper)) {
    return { kind: "ddl_table", isDestructive: false };
  }

  // ALTER TABLE
  if (/^ALTER\b/.test(upper)) {
    if (
      /\bDROP\s+(COLUMN|PRIMARY\s+KEY|FOREIGN\s+KEY|INDEX|KEY|CONSTRAINT)\b/.test(
        upper
      )
    ) {
      return {
        kind: "destructive",
        isDestructive: true,
        destructiveReason: "Alters table by dropping columns or constraints.",
      };
    }
    return { kind: "ddl_table", isDestructive: false };
  }

  // RENAME TABLE
  if (/^RENAME\b/.test(upper)) {
    return { kind: "ddl_table", isDestructive: false };
  }

  // INSERT / REPLACE
  if (/^(INSERT|REPLACE)\b/.test(upper)) {
    return { kind: "dml_insert", isDestructive: false };
  }

  // UPDATE
  if (/^UPDATE\b/.test(upper)) {
    const hasWhere = /\bWHERE\b/.test(upper);
    if (!hasWhere) {
      return {
        kind: "destructive",
        isDestructive: true,
        destructiveReason: "UPDATE without a WHERE clause affects every row.",
      };
    }
    return { kind: "dml_update", isDestructive: false };
  }

  // DELETE
  if (/^DELETE\b/.test(upper)) {
    const hasWhere = /\bWHERE\b/.test(upper);
    return {
      kind: "dml_delete",
      isDestructive: true,
      destructiveReason: hasWhere
        ? "Deletes matching rows from the table."
        : "DELETE without a WHERE clause removes every row in the table.",
    };
  }

  return {
    kind: "other",
    isDestructive: true,
    destructiveReason: "Confirm execution of this SQL statement.",
  };
}

export function shouldRequireConfirmation(
  classification: SqlClassification,
  safetyMode: SafetyMode
): boolean {
  if (safetyMode === "auto_all") return false;
  if (safetyMode === "confirm_all") {
    return classification.kind !== "read";
  }
  return classification.isDestructive;
}

/**
 * Splits a SQL script into individual statements on `;` outside quotes/comments.
 * Properly handles backslash escapes (`\'`, `\\'`) and doubled quotes (`''`, `""`).
 */
export function splitSqlStatements(script: string): string[] {
  const statements: string[] = [];
  let current = "";
  let inSingle = false;
  let inDouble = false;
  let inBacktick = false;
  let inLineComment = false;
  let inBlockComment = false;

  for (let i = 0; i < script.length; i++) {
    const ch = script[i];
    const next = script[i + 1];

    if (inLineComment) {
      current += ch;
      if (ch === "\n") inLineComment = false;
      continue;
    }

    if (inBlockComment) {
      current += ch;
      if (ch === "*" && next === "/") {
        current += "/";
        i++;
        inBlockComment = false;
      }
      continue;
    }

    if (!inSingle && !inDouble && !inBacktick) {
      if ((ch === "-" && next === "-") || ch === "#") {
        inLineComment = true;
        current += ch;
        continue;
      }
      if (ch === "/" && next === "*") {
        inBlockComment = true;
        current += "/*";
        i++;
        continue;
      }
    }

    if (inSingle) {
      current += ch;
      if (ch === "\\") {
        if (next !== undefined) {
          current += next;
          i++;
        }
      } else if (ch === "'") {
        if (next === "'") {
          current += next;
          i++;
        } else {
          inSingle = false;
        }
      }
      continue;
    }

    if (inDouble) {
      current += ch;
      if (ch === "\\") {
        if (next !== undefined) {
          current += next;
          i++;
        }
      } else if (ch === '"') {
        if (next === '"') {
          current += next;
          i++;
        } else {
          inDouble = false;
        }
      }
      continue;
    }

    if (inBacktick) {
      current += ch;
      if (ch === "`") {
        if (next === "`") {
          current += next;
          i++;
        } else {
          inBacktick = false;
        }
      }
      continue;
    }

    if (ch === "'") {
      inSingle = true;
      current += ch;
      continue;
    }
    if (ch === '"') {
      inDouble = true;
      current += ch;
      continue;
    }
    if (ch === "`") {
      inBacktick = true;
      current += ch;
      continue;
    }

    if (ch === ";") {
      const trimmed = current.trim();
      if (trimmed.length > 0) statements.push(trimmed);
      current = "";
      continue;
    }

    current += ch;
  }

  const tail = current.trim();
  if (tail.length > 0) statements.push(tail);
  return statements;
}

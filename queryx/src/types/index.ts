export interface MysqlConnectionInput {
  host: string;
  port: number;
  user: string;
  password: string;
  database?: string;
  ssl?: boolean;
}

export interface SanitizedConnection {
  host: string;
  port: number;
  user: string;
  database: string | null;
  ssl: boolean;
}

export interface SavedConnectionProfile {
  id: string;
  name: string;
  host: string;
  port: number;
  user: string;
  password?: string;
  database?: string;
  ssl?: boolean;
  rememberPassword?: boolean;
  lastUsedAt: number;
}

export interface ColumnSchema {
  name: string;
  type: string;
  nullable: boolean;
  key: string; // PRI, UNI, MUL, or ""
  defaultValue: string | null;
  extra: string;
}

export interface ForeignKeySchema {
  column: string;
  referencedTable: string;
  referencedColumn: string;
}

export interface TableSchema {
  name: string;
  rowEstimate: number | null;
  columns: ColumnSchema[];
  foreignKeys: ForeignKeySchema[];
}

export interface DatabaseSchema {
  database: string | null;
  databases: string[];
  tables: TableSchema[];
}

export type AiProviderId =
  | "openai"
  | "gemini"
  | "anthropic"
  | "ollama"
  | "custom";

export interface AiConfig {
  provider: AiProviderId;
  model: string;
  apiKey?: string;
  baseUrl?: string;
}

export interface EnvAiStatus {
  openai: boolean;
  gemini: boolean;
  anthropic: boolean;
  ollama: boolean;
}

export type SafetyMode = "balanced" | "confirm_all" | "auto_all";

export type SqlStatementKind =
  | "read"
  | "ddl_database"
  | "ddl_use"
  | "ddl_table"
  | "dml_insert"
  | "dml_update"
  | "dml_delete"
  | "destructive"
  | "other";

export interface GeneratedStatement {
  sql: string;
  summary: string;
  kind: SqlStatementKind;
  requiresConfirmation: boolean;
  destructiveReason?: string;
}

export interface InsightFinding {
  label: string;
  value: string;
  detail?: string;
}

export interface DataInsights {
  summary: string;
  keyFindings: InsightFinding[];
  observations: string[];
  generatedAt: number;
  isEmptyResult?: boolean;
}

export interface StatementExecutionResult {
  sql: string;
  summary?: string;
  kind: SqlStatementKind;
  success: boolean;
  durationMs: number;
  columns?: string[];
  rows?: Record<string, unknown>[];
  totalReturned?: number;
  truncated?: boolean;
  affectedRows?: number;
  insertId?: number | string | null;
  info?: string;
  error?: string;
  switchedDatabase?: string | null;
  insights?: DataInsights;
  insightsError?: string;
}

export type ChartType = "bar" | "pie" | "line";

export interface ChartConfig {
  type: ChartType;
  title?: string;
  xAxisKey?: string;
  yAxisKey?: string;
  xAxisLabel?: string;
  yAxisLabel?: string;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  createdAt: number;
  isFollowUp?: boolean;
  statements?: GeneratedStatement[];
  results?: StatementExecutionResult[];
  chart?: ChartConfig;
  status?: "pending_confirmation" | "executed" | "cancelled" | "error" | "info";
  error?: string;
}

export interface Conversation {
  id: string;
  title: string;
  updatedAt: number;
  messages: ChatMessage[];
}

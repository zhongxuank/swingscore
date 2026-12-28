import type { DancerRole, NewCompetitor } from "@/data/types";

const ROLE_WORDS: Record<string, DancerRole> = {
  l: "leader",
  lead: "leader",
  leads: "leader",
  leader: "leader",
  leaders: "leader",
  leading: "leader",
  f: "follower",
  follow: "follower",
  follows: "follower",
  follower: "follower",
  followers: "follower",
  following: "follower"
};

const roleOf = (cell: string): DancerRole | undefined => ROLE_WORDS[cell.trim().toLowerCase().replace(/[.:]$/, "")];

type Column = "bib" | "role" | "name" | "first" | "last";

const HEADER_WORDS: Record<string, Column> = {
  bib: "bib",
  "bib number": "bib",
  "bib no": "bib",
  "bib #": "bib",
  number: "bib",
  no: "bib",
  "#": "bib",
  role: "role",
  "dance role": "role",
  "dancer role": "role",
  position: "role",
  "lead/follow": "role",
  "lead or follow": "role",
  "leader/follower": "role",
  name: "name",
  "full name": "name",
  dancer: "name",
  competitor: "name",
  "first name": "first",
  first: "first",
  "given name": "first",
  "last name": "last",
  last: "last",
  surname: "last",
  "family name": "last"
};

const headerOf = (cell: string): Column | undefined => HEADER_WORDS[cell.trim().toLowerCase().replace(/[.:]$/, "").replace(/\s+/g, " ")];

/** A bib starts with a digit: names rarely do, so the bib can sit in any column. */
const looksLikeBib = (cell: string) => /^\d[0-9A-Za-z-]{0,11}$/.test(cell.trim());

export interface ParsedRow {
  /** 1-based line in the pasted text. */
  line: number;
  text: string;
  bib: string;
  role: DancerRole | null;
  name: string;
  /** Why this row can't be added. Absent when it is fine. */
  problem?: string;
}

export interface ParsedSheet {
  /** True when the first line was read as column headings. */
  hasHeader: boolean;
  rows: ParsedRow[];
}

function splitCells(line: string): string[] {
  if (line.includes("\t")) return line.split("\t").map((cell) => cell.trim());
  if (line.includes(",")) return line.split(",").map((cell) => cell.trim());
  return line.trim().split(/\s+/);
}

/**
 * Reads competitors pasted from a spreadsheet (Google Sheets copies cells as tab-separated text), a CSV, or
 * typed lines such as "101 L Ann Lee". A first line of headings (Bib, Role, Name, or First and Last name)
 * fixes the columns; without one, the bib is the cell that starts with a digit, the role is the cell that reads
 * L, Lead, Leader, F, Follow or Follower, and the other cells make the name. A row with no role takes
 * `defaultRole`. Every row comes back, with a problem when it can't be added. Blank lines are skipped.
 */
export function parseCompetitorSheet(text: string, defaultRole: DancerRole | null = null, existingBibs: Iterable<string> = []): ParsedSheet {
  const lines = text.split(/\r?\n/).map((raw, index) => ({ raw, line: index + 1 })).filter(({ raw }) => raw.trim() !== "");
  const taken = new Set(existingBibs);

  let columns: Array<Column | undefined> | null = null;
  if (lines.length > 0) {
    const cells = splitCells(lines[0].raw);
    const headers = cells.map(headerOf);
    if (headers.some((header) => header !== undefined) && !cells.some(looksLikeBib)) {
      columns = headers;
      lines.shift();
    }
  }

  const rows: ParsedRow[] = lines.map(({ raw, line }) => {
    const cells = splitCells(raw);
    let bib = "";
    let role: DancerRole | null = null;
    let roleText = "";
    const nameParts: string[] = [];

    if (columns) {
      const first: string[] = [];
      const last: string[] = [];
      cells.forEach((cell, index) => {
        const column = columns![index];
        if (column === "bib") bib = cell;
        else if (column === "role") {
          roleText = cell;
          role = roleOf(cell) ?? null;
        } else if (column === "name") nameParts.push(cell);
        else if (column === "first") first.push(cell);
        else if (column === "last") last.push(cell);
      });
      nameParts.push(...first, ...last);
    } else {
      cells.forEach((cell) => {
        if (cell === "") return;
        if (!bib && looksLikeBib(cell)) bib = cell;
        else if (!role && roleOf(cell)) {
          role = roleOf(cell)!;
          roleText = cell;
        } else nameParts.push(cell);
      });
    }

    const row: ParsedRow = { line, text: raw.trim(), bib: bib.trim(), role, name: nameParts.filter(Boolean).join(" ").replace(/\s+/g, " ").trim() };
    if (!row.role && roleText === "" && defaultRole) row.role = defaultRole;

    if (row.bib === "") row.problem = "No bib. Put a bib number in the row.";
    else if (!/^[0-9A-Za-z-]{1,12}$/.test(row.bib)) row.problem = `"${row.bib}" is not a bib. Use up to 12 letters, digits or dashes.`;
    else if (!row.role) row.problem = roleText ? `"${roleText}" is not a role. Use Leader or Follower (L or F).` : "No role. Add Leader or Follower (L or F).";
    else if (taken.has(row.bib)) row.problem = `Bib ${row.bib} is already used.`;
    if (!row.problem) taken.add(row.bib);
    return row;
  });

  return { hasHeader: columns !== null, rows };
}

export interface ParsedCompetitors {
  competitors: NewCompetitor[];
  problems: string[];
}

/** The rows that can be added, and a plain-words problem for each that can't. */
export function parseCompetitorLines(text: string, defaultRole: DancerRole | null = null, existingBibs: Iterable<string> = []): ParsedCompetitors {
  const { rows } = parseCompetitorSheet(text, defaultRole, existingBibs);
  return {
    competitors: rows.filter((row) => !row.problem).map((row) => ({ bib: row.bib, role: row.role!, name: row.name })),
    problems: rows.filter((row) => row.problem).map((row) => `Line ${row.line} ("${row.text}"): ${row.problem}`)
  };
}

/** A starter sheet to open in Google Sheets or Excel: the headings and two example rows. */
export const COMPETITOR_TEMPLATE_CSV = "Bib,Role,Name\n101,Leader,Example Leader\n201,Follower,Example Follower\n";

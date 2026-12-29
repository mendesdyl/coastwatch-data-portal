// The one look of a data table in a popup or dialog: as wide as its content, a rounded outline, a header
// row on a surface and a line between rows. Give the table class "cw-table", and put it in a ".table-wrap"
// that scrolls sideways only when it has to.
import { css, unsafeCSS } from "lit";

/** The rules for `selector`, for tables whose markup we don't write (a sanitised description). */
export function tableRules(selector: string) {
  const t = unsafeCSS(selector);
  return css`
    ${t} {
      inline-size: fit-content;
      max-inline-size: 100%;
      border-collapse: separate;
      border-spacing: 0;
      border: 1px solid var(--cw-border);
      border-radius: 8px;
      font-variant-numeric: tabular-nums;
    }
    ${t} th,
    ${t} td {
      padding: 6px 12px;
      text-align: start;
      vertical-align: top;
      border-block-start: 1px solid var(--cw-border-soft);
    }
    ${t} tr:first-child > * {
      border-block-start: 0;
    }
    ${t} thead + tbody tr:first-child > * {
      border-block-start: 1px solid var(--cw-border-soft);
    }
    ${t} thead th,
    ${t} tbody:first-child tr:first-child th {
      background: var(--cw-surface-3);
    }
    ${t} > :first-child tr:first-child > :first-child {
      border-start-start-radius: 7px;
    }
    ${t} > :first-child tr:first-child > :last-child {
      border-start-end-radius: 7px;
    }
  `;
}

export const tableStyles = css`
  .table-wrap {
    max-inline-size: 100%;
    overflow-x: auto;
  }
  ${tableRules(".cw-table")}
`;

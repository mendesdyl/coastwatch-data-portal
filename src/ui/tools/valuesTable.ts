// One layer's block on the popup's "Values" page: a heading band (title, date), a table of its sources and
// their values at the point, and the ERDDAP page. Data: pointSources.ts; numbers stay in the layer's units
// until here.
import { css, html, nothing } from "lit";
import { shortDateLabel } from "../../core/dates";
import { tempView, type TempView } from "../../core/temperature";
import type { TempUnit } from "../../core/temperature";
import type { Config, IsoDate, LayerStyle } from "../../core/types";
import { formatValue } from "../../map/pointValue";
import { icon } from "../icons";
import { renderUnits } from "../tooltip";
import type { Reading } from "./pointRead";
import { intervalText, shownValue, type SourceRow } from "./pointSources";

export interface ValueBlock {
  uid: string;
  /** Position in draw order, top of the map first (shared with the feature sections). */
  order: number;
  title: string;
  date: IsoDate;
  /** The units the values are in. */
  style: Pick<LayerStyle, "units" | "temperature">;
  rows: (SourceRow & { result: Reading })[];
  /** ERDDAP's page for the point. */
  link: string | null;
  /** ERDDAP's newest date when it has nothing for `date` yet; `link` is then for this date. */
  newest?: IsoDate;
}

function valueCell(config: Config, b: ValueBlock, row: ValueBlock["rows"][number], view: TempView | null) {
  const r = row.result;
  switch (r.state) {
    case "loading":
      return html`<span class="muted">Loading…</span>`;
    case "nodata":
      return html`<span class="muted">No data here</span>`;
    case "nodate":
      return html`<span class="muted">No data for this date</span>`;
    case "error":
      return html`<span class="err">Could not read (${r.message})</span>`;
    case "none":
      return html`<span class="muted">Value not available</span>`;
  }
  const units = view?.units ?? b.style.units;
  const text = `${r.interval ? "about " : ""}${shownValue(r.value, view)}${
    r.vector ? ` (x ${formatValue(r.vector.x)}, y ${formatValue(r.vector.y)})` : ""
  }`;
  return html`<strong class="value">${text}</strong
    >${units ? html` ${renderUnits(config, units, { hiddenName: true })}` : nothing}${
      r.interval ? html`<span class="sub muted">(${intervalText(r.interval, view)})</span>` : nothing
    }${row.asOf ? html`<span class="sub muted">on ${shortDateLabel(row.asOf, b.date)}</span>` : nothing}`;
}

/** `onMap`: the chain position drawing now, or null when nothing is. */
export function valueBlock(config: Config, b: ValueBlock, onMap: number | null, unit: TempUnit | null) {
  const view = tempView(b.style, unit);
  // A source nothing can read is only worth a line when it is the one on the map.
  const rows = b.rows.filter((r) => r.reader !== "none" || r.index === onMap);
  const newest = b.newest ? shortDateLabel(b.newest, b.date) : null;
  const linkText = newest ? `Open ${newest} value in ERDDAP` : "Open value in ERDDAP";
  return html`<li data-uid=${b.uid}>
    <h3 class="name">${b.title} <span class="muted">${b.date}</span></h3>
    ${
      rows.length
        ? html`<div class="table-wrap">
            <table class="cw-table values">
              <caption class="visually-hidden">
                ${b.title}, ${b.date}
              </caption>
              <thead>
                <tr>
                  <th scope="col">Source</th>
                  <th scope="col">Value</th>
                </tr>
              </thead>
              <tbody>
                ${rows.map(
                  (r) =>
                    html`<tr data-index=${r.index}>
                      <th scope="row">
                        <span class="source">${r.name}</span>
                        <span class="sub muted">${r.product}</span>
                        ${r.index === onMap ? html`<span class="badge on-map">On the map</span>` : nothing}
                      </th>
                      <td>${valueCell(config, b, r, view)}</td>
                    </tr>`,
                )}
              </tbody>
            </table>
          </div>`
        : nothing
    }
    ${newest ? html`<div class="lag muted">ERDDAP has this product up to ${newest}.</div>` : nothing}
    ${
      b.link
        ? html`<a
            class="link"
            href=${b.link}
            target="_blank"
            rel="noopener noreferrer"
            aria-label=${`${linkText}: ${b.title}`}
            >${linkText} ${icon("external")}</a
          >`
        : nothing
    }
  </li>`;
}

export const valueStyles = css`
  .name {
    margin: 0;
    font-size: 13px;
    padding: 6px 10px;
    border-radius: 8px;
    background: var(--cw-surface-2);
  }
  .values {
    inline-size: 100%;
  }
  .values th,
  .values td {
    padding: 5px 10px;
    overflow-wrap: anywhere;
  }
  .values tbody th {
    font-weight: 400;
  }
  .values td {
    inline-size: 45%;
  }
  .source {
    font-weight: 600;
  }
  .sub {
    display: block;
    font-size: 11px;
  }
  .on-map {
    text-transform: none;
  }
`;

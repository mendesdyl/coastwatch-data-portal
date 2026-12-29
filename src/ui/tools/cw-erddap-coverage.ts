// "Coverage in ERDDAP" in the layer description: what the layer's dataset covers, in our own table. Read by
// JSONP (services/erddapJsonp.ts) once per dataset and session; closing the dialog removes this element and
// aborts the request.
import { LitElement, css, html } from "lit";
import type { AppConfig } from "../../core/types";
import { readErddap } from "../../services/erddapJsonp";
import { sharedStyles } from "../styles";
import { tableStyles } from "../tableStyles";
import { coverageRows, type CoverageQuery, type CoverageRow } from "./infoFields";

const cache = new Map<string, CoverageRow[]>();

export class CwErddapCoverage extends LitElement {
  static override properties = {
    app: { attribute: false },
    query: { attribute: false },
    rows: { state: true },
    failed: { state: true },
  };
  declare app: AppConfig;
  declare query: CoverageQuery;
  declare rows: CoverageRow[] | undefined;
  declare failed: boolean;

  private abort: AbortController | null = null;
  private asked = "";

  constructor() {
    super();
    this.rows = undefined;
    this.failed = false;
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.abort?.abort();
    this.asked = "";
  }

  protected override updated(): void {
    const { url } = this.query;
    if (url === this.asked) return;
    this.asked = url;
    this.abort?.abort();
    const abort = (this.abort = new AbortController());
    this.failed = false;
    this.rows = cache.get(url);
    if (this.rows) return;
    void readErddap(this.app, url, abort.signal).then(
      (table) => {
        const rows = coverageRows(table);
        if (rows) cache.set(url, rows);
        if (abort.signal.aborted) return;
        this.rows = rows ?? undefined;
        this.failed = !rows;
      },
      () => {
        if (!abort.signal.aborted) this.failed = true;
      },
    );
  }

  override render() {
    if (!this.rows)
      return html`<p class="muted" role="status">
        ${this.failed ? "ERDDAP's coverage could not be read." : "Loading ERDDAP's coverage…"}
      </p>`;
    return html`<div class="table-wrap">
      <table class="cw-table">
        <caption class="visually-hidden">
          Coverage in ERDDAP
        </caption>
        <thead>
          <tr>
            <td></td>
            <th scope="col">From</th>
            <th scope="col">To</th>
          </tr>
        </thead>
        <tbody>
          ${this.rows.map(
            (r) =>
              html`<tr>
                <th scope="row">${r.label}</th>
                <td>${r.from}</td>
                <td>${r.to}</td>
              </tr>`,
          )}
        </tbody>
      </table>
    </div>`;
  }

  static override styles = [
    sharedStyles,
    tableStyles,
    css`
      :host {
        display: block;
        margin-block-end: 6px;
      }
      p {
        margin: 0;
        font-size: 12px;
      }
      thead td {
        background: var(--cw-surface-3);
      }
    `,
  ];
}

customElements.define("cw-erddap-coverage", CwErddapCoverage);

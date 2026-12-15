// Help panel additions: the "Take the tour" button and the active critical notices (listed here
// even after their banner was dismissed).
import { html, css } from "lit";
import { CwElement } from "../base";
import { criticalNotices, safeLinks } from "../../core/notices";
import { startTour } from "../../services/tourState";

export class CwHelpExtras extends CwElement {
  protected override watches(): boolean {
    return false;
  }

  override render() {
    const cfg = this.ctx.config;
    const critical = criticalNotices(cfg.notices?.notices ?? [], new Date());
    return html`
      ${
        cfg.tour?.steps.length
          ? html`<section>
              <h3>Tour</h3>
              <p>A short walk through the buttons, layers, date bar and legend.</p>
              <button class="btn primary" @click=${() => startTour()}>Take the tour</button>
            </section>`
          : ""
      }
      ${
        critical.length
          ? html`<section>
              <h3>Important notices</h3>
              <ul>
                ${critical.map(
                  (n) =>
                    html`<li>
                      <strong>${n.title}.</strong> ${n.text}
                      ${safeLinks(n.links).map(
                        (l) => html` <a href=${l.url} target="_blank" rel="noopener">${l.text}</a>`,
                      )}
                    </li>`,
                )}
              </ul>
            </section>`
          : ""
      }
    `;
  }

  static override styles = [
    ...CwElement.styles,
    css`
      :host {
        display: block;
        font-size: 14px;
        line-height: 1.5;
      }
      h3 {
        font-size: 13px;
        text-transform: uppercase;
        letter-spacing: 0.05em;
        color: var(--cw-fg-muted);
        margin: 16px 0 8px;
      }
      p {
        margin: 0 0 8px;
      }
      ul {
        margin: 0;
        padding-inline-start: 18px;
      }
      a {
        color: var(--cw-accent);
      }
    `,
  ];
}

customElements.define("cw-help-extras", CwHelpExtras);

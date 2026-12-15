// Bottom date control: step back/forward by the active layers' finest native step, pick a date,
// optional range end (To), time of day (used by sub-daily layers), and a scrubbable strip of recent days.
// Keyboard: [ and ] step the date anywhere outside text inputs.
import { html, css, nothing } from "lit";
import { CwElement } from "./base";
import { icon } from "./icons";
import type { AppState } from "../core/types";
import { setDate, setDateEnd } from "../core/actions";
import { isIsoDate, parseIsoDate, latestDate, stripWindow } from "../core/dates";
import { resolveUi } from "../core/ui";
import {
  atLatest,
  finestStep,
  isSubDaily,
  slotsOfDay,
  snapDateTime,
  snapToStep,
  stepDate,
  subDailyLayers,
  type Step,
} from "../core/steps";
import { latestSlotFor } from "../services/latestDates";

const TIME_HINT = "Time of day (UTC), used by hourly and 10-minute layers";
const TEN_MIN: Step = { months: 0, days: 0, minutes: 10 };
const fmtDay = new Intl.DateTimeFormat("en", { day: "numeric", timeZone: "UTC" });
const fmtWeekday = new Intl.DateTimeFormat("en", { weekday: "narrow", timeZone: "UTC" });
const fmtLong = new Intl.DateTimeFormat("en", { dateStyle: "full", timeZone: "UTC" });

export class CwDatebar extends CwElement {
  protected override watches(n: AppState, p: AppState): boolean {
    return n.date !== p.date || n.time !== p.time || n.dateEnd !== p.dateEnd || n.layers !== p.layers;
  }

  override connectedCallback(): void {
    super.connectedCallback();
    window.addEventListener("keydown", this.onKey);
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    window.removeEventListener("keydown", this.onKey);
  }

  private onKey = (e: KeyboardEvent) => {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
    const t = e.composedPath()[0] as HTMLElement | undefined;
    if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
    if (e.key === "[" || e.key === "]") {
      e.preventDefault();
      this.step(e.key === "]" ? 1 : -1);
    }
  };

  step(dir: 1 | -1): void {
    const s = this.state;
    // Stepping forward past today / now is a no-op (stepDate clamps to now).
    const next = stepDate(s.date, s.time, finestStep(s, this.ctx.config), dir);
    this.ctx.store.update((st) => setDate(st, next.date, next.time));
  }

  private onDate(e: Event) {
    const v = (e.target as HTMLInputElement).value;
    if (isIsoDate(v)) this.ctx.store.update((s) => setDate(s, v)); // future dates clamp to today
    // Re-sync the input when the clamped value equals the current state (no re-render happens).
    (e.target as HTMLInputElement).value = this.state.date;
  }

  /** Hour or minute picked: combine with the other part, snap to the slot grid and never pass now. */
  private onTimePart(part: "hour" | "minute", e: Event) {
    const v = (e.target as HTMLSelectElement).value;
    const fine = finestStep(this.state, this.ctx.config);
    const step = isSubDaily(fine) ? fine : TEN_MIN; // daily only: keep the chosen time on the 10-minute grid
    this.ctx.store.update((s) => {
      const [hh = "00", mm = "00"] = snapToStep(s.time ?? "00:00", step).split(":");
      const next = part === "hour" ? `${v}:${mm}` : `${hh}:${v}`;
      const r = snapDateTime(s.date, next, step);
      return setDate(s, r.date, r.time);
    });
    // Re-sync when the choice was clamped to now and the state did not change.
    this.requestUpdate();
  }

  /** The newest slot to jump to: the first sub-daily layer's latest, else today (daily). */
  private goLatest() {
    const s = this.state;
    const first = subDailyLayers(s, this.ctx.config)[0];
    const slot = first ? latestSlotFor(this.ctx.config, this.ctx.latest, first.inst.id) : null;
    this.ctx.store.update((st) =>
      slot ? setDate(st, slot.date, slot.time) : setDate(st, latestDate(), st.time),
    );
  }

  /**
   * Hour / minute selects: always enabled. With a sub-daily layer active they follow its slot grid;
   * otherwise they offer 00-23 and 00,10,...,50, and the choice is kept in state.time so it applies
   * as soon as an hourly or 10-minute layer is added. Never a time later than now on today.
   */
  private timeControls(step: Step, date: string, time: string | null) {
    const sub = isSubDaily(step);
    const slots = sub ? slotsOfDay(step) : [];
    // Without a sub-daily layer the minutes still sit on a 10-minute grid, so the select shows the value.
    const [hh = "00", mm = "00"] = snapToStep(time ?? "00:00", sub ? step : TEN_MIN).split(":");
    const now = snapDateTime(latestDate(), new Date().toISOString().slice(11, 16), step);
    const limit = date === now.date ? (now.time ?? new Date().toISOString().slice(11, 16)) : "99:99";
    const hours = sub
      ? [...new Set(slots.map((t) => t.slice(0, 2)))]
      : Array.from({ length: 24 }, (_, i) => String(i).padStart(2, "0"));
    const minutes = sub ? [...new Set(slots.map((t) => t.slice(3)))] : ["00", "10", "20", "30", "40", "50"];
    return html`<span class="time" title=${TIME_HINT}>
      <label for="hour">Hour</label>
      <select
        id="hour"
        class="time-part"
        aria-label="Hour (UTC)"
        title=${TIME_HINT}
        .value=${hh}
        @change=${(e: Event) => this.onTimePart("hour", e)}
      >
        ${hours.map((h) => html`<option value=${h} ?selected=${h === hh} ?disabled=${`${h}:00` > limit}>${h}</option>`)}
      </select>
      ${
        minutes.length > 1
          ? html`<label for="minute">Min</label>
              <select
                id="minute"
                class="time-part"
                aria-label="Minute (UTC)"
                title=${TIME_HINT}
                .value=${mm}
                @change=${(e: Event) => this.onTimePart("minute", e)}
              >
                ${minutes.map(
                  (m) =>
                    html`<option value=${m} ?selected=${m === mm} ?disabled=${`${hh}:${m}` > limit}>
                      ${m}
                    </option>`,
                )}
              </select>`
          : html`<span aria-hidden="true">:${mm}</span>`
      }
      <span class="utc">UTC</span>
    </span>`;
  }

  private onEnd(e: Event) {
    const v = (e.target as HTMLInputElement).value;
    // Empty clears the range; a typed date is clamped to [date, latest] by setDateEnd.
    this.ctx.store.update((s) => setDateEnd(s, isIsoDate(v) ? v : null));
    (e.target as HTMLInputElement).value = this.state.dateEnd ?? "";
  }

  override render() {
    const s = this.state;
    const today = latestDate();
    const step = finestStep(s, this.ctx.config);
    const subDaily = isSubDaily(step);
    // Rolling window centred on the selection, never past the latest selectable date.
    const days = stripWindow(s.date, today, resolveUi(this.ctx.config.app).dateStripDays);
    const atMax = atLatest(s.date, s.time, step);
    return html`
      <div class="bar" role="group" aria-label="Date">
        <button
          class="icon-btn"
          aria-label="Previous date"
          title="Previous ([)"
          @click=${() => this.step(-1)}
        >
          ${icon("chevronLeft")}
        </button>
        <label class="visually-hidden" for="date">Date (UTC)</label>
        <input id="date" type="date" .value=${s.date} max=${today} @change=${this.onDate} />
        ${this.timeControls(step, s.date, s.time)}
        <button
          class="icon-btn"
          aria-label="Next date"
          title="Next (])"
          ?disabled=${atMax}
          aria-disabled=${atMax ? "true" : "false"}
          @click=${() => this.step(1)}
        >
          ${icon("chevronRight")}
        </button>
        <button
          class="btn today"
          ?disabled=${!subDaily && s.date === today}
          title=${subDaily ? "Today, at the newest time" : "Today"}
          @click=${() => (subDaily ? this.goLatest() : this.ctx.store.update((st) => setDate(st, today)))}
        >
          Today
        </button>
        <span class="to">
          <label for="end">To</label>
          <input
            id="end"
            type="date"
            title="Range end (UTC), optional: used by time series and downloads. Empty = a single date."
            .value=${s.dateEnd ?? ""}
            min=${s.date}
            max=${today}
            @change=${this.onEnd}
          />
          ${
            s.dateEnd
              ? html`<button
                  class="icon-btn to-clear"
                  aria-label="Clear the To date"
                  title="Clear the To date"
                  @click=${() => this.ctx.store.update((st) => setDateEnd(st, null))}
                >
                  ${icon("close")}
                </button>`
              : nothing
          }
        </span>
        <ol class="strip" aria-label="Days around the selected date">
          ${days.map((d) => {
            const sel = d === s.date;
            const inRange = s.dateEnd !== null && d > s.date && d <= s.dateEnd;
            const date = parseIsoDate(d);
            return html`<li>
              <button
                class=${`day ${sel ? "sel" : ""} ${inRange ? "in-range" : ""}`}
                aria-pressed=${sel}
                aria-current=${sel ? "date" : nothing}
                title=${fmtLong.format(date)}
                @click=${() => this.ctx.store.update((st) => setDate(st, d))}
              >
                <span class="wd" aria-hidden="true">${fmtWeekday.format(date)}</span>
                <span aria-hidden="true">${fmtDay.format(date)}</span>
                <span class="visually-hidden">${fmtLong.format(date)}</span>
              </button>
            </li>`;
          })}
        </ol>
      </div>
    `;
  }

  static override styles = [
    ...CwElement.styles,
    css`
      .bar {
        display: flex;
        align-items: center;
        gap: 4px;
        flex-wrap: wrap;
        justify-content: center;
        padding: 6px 8px;
        background: var(--cw-surface);
        border: 1px solid var(--cw-border);
        border-radius: 12px;
        box-shadow: var(--cw-shadow);
        max-inline-size: 100%;
      }
      .time {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        white-space: nowrap;
      }
      .time label,
      .utc {
        font-size: 12px;
        color: var(--cw-fg-muted);
      }
      .time-part {
        inline-size: auto;
        min-block-size: 32px;
        padding: 2px 4px;
      }
      /* Disabled: still readable (muted text on a flat surface), not faded below AA contrast. */
      .time-part:disabled {
        color: var(--cw-fg-muted);
        background: var(--cw-surface);
        border-style: dashed;
        opacity: 1;
        cursor: not-allowed;
      }
      .to {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        white-space: nowrap;
      }
      .to label {
        font-size: 12px;
        color: var(--cw-fg-muted);
      }
      .to-clear {
        inline-size: 32px;
        block-size: 32px;
      }
      .today {
        padding-block: 4px;
      }
      .today:disabled {
        opacity: 0.5;
        cursor: default;
      }
      .strip {
        display: flex;
        gap: 2px;
        list-style: none;
        margin: 0 0 0 8px;
        padding: 0;
      }
      .day {
        display: grid;
        align-content: center;
        inline-size: 32px;
        min-block-size: 36px;
        padding-block: 2px;
        border-radius: 6px;
        font-size: 12px;
        line-height: 1.2;
        color: var(--cw-fg-muted);
        text-align: center;
      }
      @media (prefers-reduced-motion: no-preference) {
        .day {
          transition:
            background-color 0.15s,
            color 0.15s;
        }
      }
      .day:hover {
        background: var(--cw-hover);
        color: var(--cw-fg);
      }
      .day .wd {
        font-size: 10px;
      }
      .day.in-range {
        background: var(--cw-accent-bg);
      }
      .day.sel {
        background: var(--cw-accent);
        color: var(--cw-on-accent);
      }
      @media (max-width: 640px) {
        .bar {
          gap: 2px 4px;
          padding: 4px 6px;
        }
        .icon-btn {
          inline-size: 40px;
          block-size: 40px;
        }
        .to-clear {
          inline-size: 40px;
          block-size: 40px;
        }
        .time-part,
        input[type="date"] {
          min-block-size: 40px;
        }
        /* Row 1: date and arrows; row 2: time; row 3: To (with its clear button); row 4: the days. */
        .to {
          flex: 1 1 100%;
          justify-content: center;
          order: 1;
        }
        .time {
          flex: 1 1 100%;
          justify-content: center;
          order: 1;
        }
        .strip {
          order: 2;
        }
        /* The five days take a full row of equal 40px+ touch targets. */
        .strip {
          flex: 1 1 100%;
          margin: 0;
          gap: 4px;
        }
        .strip li {
          flex: 1 1 0;
          min-inline-size: 0;
        }
        .day {
          inline-size: 100%;
          min-block-size: 40px;
        }
      }
    `,
  ];
}

customElements.define("cw-datebar", CwDatebar);

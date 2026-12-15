// Bottom date control: step back/forward by the active layers' finest native step, pick a date,
// optional range end, time of day for sub-daily layers, and a scrubbable strip of recent days.
// Keyboard: [ and ] step the date anywhere outside text inputs.
import { html, css, nothing } from "lit";
import { CwElement } from "./base";
import { icon } from "./icons";
import type { AppState } from "../core/types";
import { setDate, setDateEnd } from "../core/actions";
import { addDays, isIsoDate, parseIsoDate, latestDate } from "../core/dates";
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

const STRIP_DAYS = 14;
const fmtDay = new Intl.DateTimeFormat("en", { day: "numeric", timeZone: "UTC" });
const fmtWeekday = new Intl.DateTimeFormat("en", { weekday: "narrow", timeZone: "UTC" });
const fmtLong = new Intl.DateTimeFormat("en", { dateStyle: "full", timeZone: "UTC" });

export class CwDatebar extends CwElement {
  static override properties = { ...CwElement.properties, rangeOn: { state: true } };
  declare rangeOn: boolean;

  constructor() {
    super();
    this.rangeOn = false;
  }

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
    const step = finestStep(this.state, this.ctx.config);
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

  private timeControls(step: Step, date: string, time: string | null) {
    const slots = slotsOfDay(step);
    const [hh = "00", mm = "00"] = snapToStep(time ?? "00:00", step).split(":");
    const now = snapDateTime(latestDate(), new Date().toISOString().slice(11, 16), step);
    const limit = date === now.date ? (now.time ?? "23:59") : "99:99";
    const hours = [...new Set(slots.map((t) => t.slice(0, 2)))];
    const minutes = [...new Set(slots.map((t) => t.slice(3)))];
    return html`<label class="visually-hidden" for="hour">Hour (UTC)</label>
      <select id="hour" class="time-part" .value=${hh} @change=${(e: Event) => this.onTimePart("hour", e)}>
        ${hours.map((h) => html`<option value=${h} ?selected=${h === hh} ?disabled=${`${h}:00` > limit}>${h}</option>`)}
      </select>
      ${
        minutes.length > 1
          ? html`<span aria-hidden="true">:</span>
              <label class="visually-hidden" for="minute">Minute (UTC)</label>
              <select
                id="minute"
                class="time-part"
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
      <span class="muted utc">UTC</span>`;
  }

  private onEnd(e: Event) {
    const v = (e.target as HTMLInputElement).value;
    if (isIsoDate(v)) this.ctx.store.update((s) => setDateEnd(s, v));
    (e.target as HTMLInputElement).value = this.state.dateEnd ?? this.state.date;
  }

  private toggleRange() {
    this.rangeOn = !(this.rangeOn || this.state.dateEnd !== null);
    if (!this.rangeOn) this.ctx.store.update((s) => setDateEnd(s, null));
    else this.ctx.store.update((s) => setDateEnd(s, addDays(s.date, 7))); // setDateEnd caps at today
  }

  override render() {
    const s = this.state;
    const today = latestDate();
    const step = finestStep(s, this.ctx.config);
    const subDaily = isSubDaily(step);
    const range = this.rangeOn || s.dateEnd !== null;
    // Strip ends at today (never later), or at the selected date + a week if the selection is far back.
    const stripEnd = addDays(s.date, 7) < today ? addDays(s.date, 7) : today;
    const days = Array.from({ length: STRIP_DAYS }, (_, i) => addDays(stripEnd, i - STRIP_DAYS + 1));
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
        ${subDaily ? this.timeControls(step, s.date, s.time) : nothing}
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
          class="icon-btn"
          aria-label="Date range"
          title="Date range (for time series and searches)"
          aria-pressed=${range}
          @click=${this.toggleRange}
        >
          ${icon("calendar")}
        </button>
        ${
          range
            ? html`<label class="visually-hidden" for="end">Range end</label>
                <span aria-hidden="true">→</span>
                <input
                  id="end"
                  type="date"
                  .value=${s.dateEnd ?? s.date}
                  min=${s.date}
                  max=${today}
                  @change=${this.onEnd}
                />`
            : nothing
        }
        <button
          class="btn today"
          ?disabled=${!subDaily && s.date === today}
          title=${subDaily ? "Today, at the newest time" : "Today"}
          @click=${() => (subDaily ? this.goLatest() : this.ctx.store.update((st) => setDate(st, today)))}
        >
          Today
        </button>
        <ol class="strip" aria-label="Recent days">
          ${days.map((d) => {
            const sel = d === s.date;
            const inRange = s.dateEnd !== null && d > s.date && d <= s.dateEnd;
            const date = parseIsoDate(d);
            return html`<li>
              <button
                class=${`day ${sel ? "sel" : ""} ${inRange ? "in-range" : ""}`}
                aria-pressed=${sel}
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
      .utc {
        font-size: 12px;
      }
      .time-part {
        inline-size: auto;
        min-block-size: 32px;
        padding: 2px 4px;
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
        inline-size: 28px;
        padding-block: 2px;
        border-radius: 6px;
        font-size: 12px;
        line-height: 1.2;
        color: var(--cw-fg-muted);
        text-align: center;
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
      @media (max-width: 900px) {
        .strip {
          display: none;
        }
      }
    `,
  ];
}

customElements.define("cw-datebar", CwDatebar);

// The grey rounded pill used for date ranges ("2002-09-01 – 2016-12-31", "Latest: 12 Dec 2026").
// Shared so the layer list and the "On the map" cards look the same. Colours: theme.css --cw-tag-*.
import { css } from "lit";

export const dateTagStyles = css`
  .date-tag {
    display: block;
    inline-size: fit-content;
    max-inline-size: 100%;
    padding: 1px 8px;
    border-radius: 999px;
    background: var(--cw-tag-bg);
    color: var(--cw-tag-fg);
    font-size: 11px;
    line-height: 1.3;
    font-variant-numeric: tabular-nums;
  }
`;

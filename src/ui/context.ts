// The objects every UI component needs, passed down as the `ctx` property.
import type { Store } from "../core/store";
import type { AppState, Config } from "../core/types";
import type { MapApi } from "../map/createMap";
import type { StatusMessage } from "../map/registry";
import type { StatusBus } from "../services/status";
import type { ActiveSources } from "../services/activeSources";
import type { SnapshotClient } from "../services/snapshots";
import type { CoverageIndex } from "../services/coverage";
import type { LatestDates } from "../services/latestDates";
import type { SlotIndex } from "../services/slots";
import type { ServiceKeys } from "../services/serviceKeys";
import type { TempUnitPref } from "../services/tempUnit";

export interface AppContext {
  config: Config;
  store: Store<AppState>;
  map: MapApi;
  status: StatusBus;
  snapshots: SnapshotClient;
  latest: LatestDates;
  /** Which dates each layer has data for, over all its services. */
  coverage: CoverageIndex;
  /** Which service draws each layer right now. Use `active.cfgFor(cfg, inst)` before reading `source`. */
  active: ActiveSources;
  /** Available sub-daily slots per layer and day (snapshot); `noSlots` when unknown. */
  slots: SlotIndex;
  /** The user's own keys for services that need one. Never part of the URL state. */
  keys: ServiceKeys;
  /** The unit temperatures are shown in (display only). See core/temperature.ts. */
  temps: TempUnitPref;
}

export type { StatusMessage };

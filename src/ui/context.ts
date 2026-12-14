// The objects every UI component needs, passed down as the `ctx` property.
import type { Store } from "../core/store";
import type { AppState, Config } from "../core/types";
import type { MapApi } from "../map/createMap";
import type { StatusMessage } from "../map/registry";
import type { StatusBus } from "../services/status";
import type { SnapshotClient } from "../services/snapshots";
import type { LatestDates } from "../services/latestDates";

export interface AppContext {
  config: Config;
  store: Store<AppState>;
  map: MapApi;
  status: StatusBus;
  snapshots: SnapshotClient;
  latest: LatestDates;
}

export type { StatusMessage };

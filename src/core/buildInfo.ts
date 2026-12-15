// Build metadata injected by vite.config.ts. Falls back to dev values where the globals are not defined.
export type Channel = "release" | "next" | "dev";

export interface BuildInfo {
  version: string;
  commit: string;
  channel: Channel;
}

export function getBuildInfo(): BuildInfo {
  return {
    version: typeof __APP_VERSION__ === "string" ? __APP_VERSION__ : "0.0.0",
    commit: typeof __APP_COMMIT__ === "string" ? __APP_COMMIT__ : "unknown",
    channel: typeof __APP_CHANNEL__ === "string" ? __APP_CHANNEL__ : "dev",
  };
}

/** Where the released site lives, given this build's base path (the preview sits at <release>/next/). */
export function releaseUrl(base: string): string {
  return base.replace(/next\/$/, "");
}

export function describeBuild(info: BuildInfo): string {
  if (info.channel === "next") return `Preview build of main (${info.commit}), not a release`;
  if (info.channel === "dev") return `Development build ${info.version} (${info.commit})`;
  return `Version ${info.version} (${info.commit})`;
}

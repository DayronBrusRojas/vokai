import { existsSync } from "node:fs";
import path from "node:path";
import { worlds, type WorldId } from "./components/landing/world-covers";

export function editorialCoverPath(id: WorldId) {
  return path.join(
    process.cwd(),
    "data",
    "local",
    "editorial-private",
    `${id}.webp`,
  );
}

export function localEditorialHost(host: string | null) {
  return (
    process.env.NODE_ENV === "development" &&
    /^(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i.test(host ?? "")
  );
}

export function hasPrivateCoverSet() {
  return worlds.every(({ id }) => existsSync(editorialCoverPath(id)));
}

import { useSeasonStore } from "../store/season.js";
import type { EmptyNewsChoice } from "./MarketSettings.js";

/** What Continue does after a race without news, and the way to change it, off the store. */
export function useEmptyNews(): EmptyNewsChoice {
  const stop = useSeasonStore((state) => state.stopAtEmptyNews);
  const onChange = useSeasonStore((state) => state.setStopAtEmptyNews);
  return { stop, onChange };
}

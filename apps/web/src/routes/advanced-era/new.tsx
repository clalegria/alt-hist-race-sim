import { createFileRoute } from "@tanstack/react-router";
import { AdvancedEraPicker } from "../../components/SeasonPicker.js";
import { useEmptyNews } from "../../components/useEmptyNews.js";
import { SetupPage } from "../../run-routes.js";
import { useSeasonStore } from "../../store/season.js";

/** `/advanced-era/new` — choosing the year an advanced era starts from, and its rules. */
export const Route = createFileRoute("/advanced-era/new")({ component: AdvancedEraSetupPage });

function AdvancedEraSetupPage() {
  const startAdvancedEra = useSeasonStore((state) => state.startAdvancedEra);
  const emptyNews = useEmptyNews();
  return (
    <SetupPage
      start={startAdvancedEra}
      picker={(onStart) => <AdvancedEraPicker onStart={onStart} emptyNews={emptyNews} />}
    />
  );
}

import { createFileRoute } from "@tanstack/react-router";
import { guardRunPage, RunPlacePage } from "../../../../../run-routes.js";

/** `/run/1984/round/3/news` — an advanced era's driver market after one race, round counted from 1. */
export const Route = createFileRoute("/run/$year/round/$round/news")({
  beforeLoad: ({ params }) => {
    guardRunPage("news", params);
  },
  component: function NewsRoute() {
    return <RunPlacePage page="news" params={Route.useParams()} />;
  },
});

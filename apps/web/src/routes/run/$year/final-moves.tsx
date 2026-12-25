import { createFileRoute } from "@tanstack/react-router";
import { guardRunPage, RunPlacePage } from "../../../run-routes.js";

/** `/run/1984/final-moves` — an advanced era's driver market after the last race. */
export const Route = createFileRoute("/run/$year/final-moves")({
  beforeLoad: ({ params }) => {
    guardRunPage("finalMoves", params);
  },
  component: function FinalMovesRoute() {
    return <RunPlacePage page="finalMoves" params={Route.useParams()} />;
  },
});

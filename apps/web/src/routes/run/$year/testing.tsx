import { createFileRoute } from "@tanstack/react-router";
import { guardRunPage, RunPlacePage } from "../../../run-routes.js";

/** `/run/1984/testing` — an advanced era's pre-season testing. */
export const Route = createFileRoute("/run/$year/testing")({
  beforeLoad: ({ params }) => {
    guardRunPage("testing", params);
  },
  component: function TestingRoute() {
    return <RunPlacePage page="testing" params={Route.useParams()} />;
  },
});

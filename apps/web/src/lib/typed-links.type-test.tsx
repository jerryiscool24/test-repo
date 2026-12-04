// Type-level test, checked by `pnpm typecheck` (never imported by the app).
// Links are typed against the generated route tree, so a link to a route that
// doesn't exist must fail the typecheck. If it stops failing, the
// `@ts-expect-error` below becomes unused and the typecheck fails instead.
import { Link } from "@tanstack/react-router";

export const LinkToExistingRoute = () => <Link to="/">Home</Link>;

// @ts-expect-error "/does-not-exist" is not a route
export const LinkToMissingRoute = () => <Link to="/does-not-exist">Nowhere</Link>;

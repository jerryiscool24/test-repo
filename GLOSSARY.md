# Boilerplate

The shared vocabulary of this repository: how its code is cut into pieces and where it runs. People and agents use these words in issues, PRs, commit messages and code.

## Code structure

**Slice**:
<!-- example:start -->
One user-facing capability built through every layer, from the shared schema and database table to the API, the UI and the tests. Notes is the reference slice, and new features copy its shape.
<!-- example:end -->
<!-- no-example: One user-facing capability built through every layer, from the shared schema and database table to the API, the UI and the tests. New features copy the shape of the template's notes slice. -->
_Avoid_: Vertical, feature (for the whole cut)

**Module**:
The part of a slice that lives in the API: a self-contained folder of routes, plus a service and a repo when it has business rules or tables. A module never reaches into another module's repo.
_Avoid_: Controller, component, package

**Routes**:
The module's HTTP layer: it validates the request, calls the service and turns the result into a response. It holds no business rules.
_Avoid_: Controller, handler (for the layer)

**Service**:
The module's business rules, written with no knowledge of HTTP. It receives validated input and returns data or throws a typed application error.
_Avoid_: Manager, use case, helper

**Repo**:
The module's database access: the only place that queries the module's tables. Only its own module's service uses it.
_Avoid_: Repository, DAO, model

**Feature folder**:
The part of a slice that lives in the web app: its query hooks and components, grouped by slice name. Route files stay thin and point at it.
_Avoid_: Page, module (in the web app)

**Seam**:
A public boundary that tests exercise: the API over HTTP, the browser, or the template itself. Tests check behavior at a seam, never internal functions.
_Avoid_: Layer (for testing), unit

## Running the system

**Environment**:
One deployed copy of the system, staging or production, with its own server, database, bucket and secret path. Staging always runs the latest `main`; production runs a tag already proven in staging.
_Avoid_: Stage, tier, instance

**Local stack**:
The whole system running on a developer's machine under Docker Compose, with local stand-ins for storage and email. It is not an environment.
_Avoid_: Dev environment, local environment

**Image tag**:
The git SHA that names one build of the API and web images. A deploy or a rollback means sending an image tag to an environment.
_Avoid_: Version, build number, release (for this)

**Release**:
A version number with a changelog entry and a GitHub Release, recording what shipped. A release doesn't deploy anything.
_Avoid_: Deploy, tag (for this)

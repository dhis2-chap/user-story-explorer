# Hosting the user-story explorer

## Recommendation

Keep the application in a separate repository, provisionally
`dhis2-chap/user-story-explorer`, and publish the frontend at
`https://chap-sandbox.dhis2.org/user-stories/`. Keep
[`dhis2-chap/user-stories`](https://github.com/dhis2-chap/user-stories) as the
canonical source of story YAML. The viewer consumes that data; it does not add
an application dependency tree or framework configuration to the story
repository. The source repository gets only a small push-notification workflow.

## Static frontend on Chap Sandbox

The Sandbox's public documentation supports standalone static builds under
their own URL directories and deployment from a separate GitHub repository.
The Next.js application can therefore be hosted alongside the existing apps.
The root website responded successfully during this investigation; the proposed
`/user-stories/` path was unused on 11 December 2026.

Use the following Next.js configuration:

```ts
const nextConfig = {
  output: "export",
  basePath: process.env.NEXT_PUBLIC_BASE_PATH || "",
  trailingSlash: true,
};

export default nextConfig;
```

Build for Sandbox with:

```sh
NEXT_PUBLIC_BASE_PATH=/user-stories npm run build
```

Next's static export produces an `out/` directory. Copy its **contents** into
the host's `user-stories` directory; do not add a second nested `user-stories`
directory. `basePath` is embedded at build time, so a build for the root path
must be rebuilt before deploying under `/user-stories`. Next links apply the
prefix automatically, while public asset URLs and direct fetch URLs must be
checked explicitly. See [Next.js static exports](https://nextjs.org/docs/app/guides/static-exports)
and [basePath](https://nextjs.org/docs/app/api-reference/config/next-config-js/basePath).

Keep the explorer on its root route with filters and selected stories encoded
in query parameters. This lets shared links and browser reloads resolve to the
same exported `index.html`, without a server-side route fallback. A full Next.js
server, API routes, Server Actions, and runtime image optimization are not part
of this static deployment.

The one-time host and repository setup follows the
[Sandbox publishing guide](https://github.com/dhis2-chap/chap-sandbox/blob/main/README.md#publishing-something-new):

1. A host maintainer creates `/mnt/data/www/user-stories`, owned by `deploy`.
2. Provision a deployment key restricted to that directory using `rrsync`.
3. Store its private half as the new repository's `CHAP_SANDBOX_SSH_KEY` secret.
4. Adapt the [existing deployment workflow](https://github.com/dhis2-chap/chap-sandbox/blob/main/.github/workflows/deploy.yml)
   to build with the base path above and copy `out/`, preserving the pinned SSH
   host key.
5. Add the explorer to the [Sandbox homepage](https://github.com/dhis2-chap/chap-sandbox/blob/main/site/index.html).

A static directory on the existing hostname does not require a new DNS record
or application process. Everything deployed there is publicly readable, so the
build should contain only the public story data and app assets.

## Keeping the published snapshot current

The [refresh process](refresh.md) resolves upstream main to one immutable SHA,
fetches and validates all five YAML files, and proposes a snapshot update in the
explorer repository. A push notification from `user-stories` triggers the refresh;
a daily check catches missed notifications. Ordinary builds use the committed
snapshot, so each app revision remains reproducible. Invalid source content
leaves the previous snapshot intact.

Merging the refresh PR runs the normal build. Once Sandbox deployment is wired,
deploy that successful default-branch artifact. Until then deployment remains
manual; neither a notification nor a data sync changes the public page by itself.
The page displays its source commit and fetch date. Rebuild the page after a
local sync.

The push trigger, daily refresh and deployment need hosted-repository setup;
none are active merely by running this local prototype. See the exact activation
steps and required credentials in [refresh.md](refresh.md).

## Current status

The frontend exports successfully under `/user-stories` and is served locally.
No remote application repository, deployment key, Sandbox directory or published
page has been provisioned by this prototype. The source repository needs only
the small notification workflow described in [refresh.md](refresh.md).

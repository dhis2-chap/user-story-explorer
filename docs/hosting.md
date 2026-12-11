# Hosting the user-story explorer

## Recommendation

Keep the application in a separate repository, provisionally
`dhis2-chap/user-story-explorer`, and publish the frontend at
`https://chap-sandbox.dhis2.org/user-stories/`. Keep
[`dhis2-chap/user-stories`](https://github.com/dhis2-chap/user-stories) as the
canonical source of story YAML. The viewer consumes that data; it does not add
an application dependency tree, framework configuration, or deployment files to
the story repository.

Start the companion MCP service locally over stdio. A shared, authenticated MCP
endpoint can be added on Sandbox later without changing the static frontend's
hosting model. The HTTP endpoint described below is a proposal, not a deployed
service.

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

## Data freshness without modifying the source repository

Fetch and validate the public YAML during the frontend's build, recording the
source commit SHA and fetch time with the generated data. Display those values
so a meeting participant can tell which story revision they are discussing.
Fail the build on invalid YAML, duplicate IDs, or unsupported field values;
keep serving the previous successful deployment.

For the first hosted version, use manual deployment plus a scheduled refresh
workflow in the **explorer** repository. This avoids adding a dispatch workflow
to the story repository. A later repository webhook could trigger refreshes
immediately if the team wants that integration. Do not imply that a bundled
snapshot is live GitHub data.

For MCP search, share the same schema validation and normalization logic with
the viewer. Return source IDs and commit provenance with results. A search
service may refresh more frequently than the website; its responses should say
which revision they searched.

## Companion MCP: local first

Stdio runs the server as a subprocess of the user's MCP client. It needs no
public port, reverse proxy, hosted login, or shared service account. This is a
useful first delivery for searching stories and preparing new ones. The MCP
authorization specification treats stdio credentials as local environment
configuration, separately from its HTTP authorization flow. See
[MCP authorization](https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization).

Implemented behavior:

- Search and read tools use the public repository, with a cache and an explicitly
  labeled bundled snapshot when refreshing fails.
- `create_user_story` defaults to returning a validated YAML preview and target
  file path. Previewing does not write a local file or change GitHub.
- Creation always validates against fresh upstream data and rejects an existing
  story ID. It does not use the bundled fallback for proposals.
- The preview includes a token valid for 15 minutes, bound to the proposed YAML,
  target file and source commit. Show that exact preview to the user before
  requesting publication.
- Publication requires `createPullRequest=true`, the matching preview token,
  unchanged main, `CHAP_STORIES_ALLOW_WRITES=true` and a scoped `GITHUB_TOKEN`.
  It creates a proposal branch and pull request, leaving main unchanged.
- The preview token is consumed before the first write. There are no automatic
  retries. After a partial failure, inspect the reported branch before trying
  again; the tool does not claim retry-safe or transactional publication.

Tool documentation and the client distinguish preparing a preview from
publishing it. GitHub authentication and repository permissions remain the
authority for writes.
Do not put a GitHub token in a `NEXT_PUBLIC_*` variable or static asset.

## A shared MCP endpoint on Sandbox

For clients that need a remote URL, propose:

```text
https://chap-sandbox.dhis2.org/user-stories-mcp/mcp
```

The static file server cannot run this endpoint. The public Sandbox guide
supports a separate Docker Compose service with a Traefik route for
[applications that need a server](https://github.com/dhis2-chap/chap-sandbox/blob/main/README.md#3-something-that-needs-a-server).
That is a separate infrastructure change to coordinate with the host
maintainers, after the service has been implemented and tested.

Proposed service arrangement:

```text
Browser -> /user-stories/ -> exported HTML, CSS, JavaScript and story snapshot
MCP client -> /user-stories-mcp/mcp -> MCP process -> public story repository
                                                  -> authenticated GitHub writes
```

Give the MCP process its own container and explicit route. Preserve the request
path expected by its HTTP adapter. Keep the frontend build independent so a
service outage does not prevent browsing the last exported snapshot.

Use Streamable HTTP through an SDK compatible with the intended clients.
The published 2026-07-28 protocol accepts POST at one endpoint, returning JSON or
a request-scoped SSE stream; it removed the older standing GET stream and
protocol-level sessions. Do not assume a 2025-era SDK and every target client
support the same revision. Validate request origins and ensure the proxy does
not buffer SSE responses. See the [Streamable HTTP specification](https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/streamable-http).

For remote creation, authenticate each caller and authorize each repository
write. Prefer the MCP HTTP authorization flow for general client compatibility,
with credentials scoped to the service. GitHub sign-in can participate in the
identity flow, but GitHub API credentials are a separate downstream permission;
an MCP login alone does not establish repository write access. Keep those
credentials on the server, and have the service produce a branch or pull
request rather than silently changing the default branch. See
[MCP authorization](https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization).

Before making the service public, exercise it through the actual HTTPS route:
tool discovery, search, an authorized create in a test repository, rejected
unauthorized writes, duplicate retry handling, and reconnect or stream
behavior for each supported client. Static frontend deployment success does
not verify the MCP service.

## Delivery boundaries

The prototype and this recommendation do not provision a repository, add host
keys, register an OAuth application, alter Sandbox infrastructure, or deploy a
remote MCP service. The next hosting step is the static frontend setup above.
The remote MCP phase follows once client targets and write semantics are
settled and a reviewable service implementation exists.

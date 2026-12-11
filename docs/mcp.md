# User-story MCP

The companion MCP shares the viewer's typed YAML catalog. It runs locally over stdio; it is not a hosted endpoint. It uses the official [MCP TypeScript SDK v2](https://github.com/modelcontextprotocol/typescript-sdk), currently `@modelcontextprotocol/server` 2.5.0.

## Run and connect

Install dependencies with `pnpm install`, then run `pnpm mcp`. For a desktop MCP client, use a configuration like this, replacing the checkout path:

```json
{
  "mcpServers": {
    "chap-user-stories": {
      "command": "pnpm",
      "args": [
        "--dir", "/absolute/path/to/user-story-explorer",
        "exec", "tsx", "mcp/server.ts"
      ]
    }
  }
}
```

The server writes protocol messages to stdout. No GitHub token is needed for public reads or YAML previews. An optional `GITHUB_TOKEN` raises the GitHub API rate limit. Supply credentials through the client's secret/environment configuration, never commit them or put them into browser code.

## Tools

| Tool | Behavior |
| --- | --- |
| `search_stories` | Searches all query words across ids, goals, reader names, outcomes, notes and Jira keys. Optional reader, domain, status, need and importance filters. Returns the total and a bounded result list. |
| `get_story` | Returns the complete story, reader, starting points, outcomes and immutable source link. |
| `list_readers` | Returns reader keys, descriptions and story counts. |
| `create_user_story` | Validates and previews a new story by default. With explicit write configuration and an approved matching preview, creates a proposal branch and pull request. |

Every read carries a source commit and fetch time. Reads refresh from GitHub at most once per minute. All five source files are fetched at one immutable commit. If refreshing fails, the tool explicitly labels the result `bundled-fallback` and reports the bundled snapshot's fetch timestamp. Creation always requires a fresh successful upstream read; it never falls back.

Stories describe intended user outcomes. `current` does not establish that software or documentation already fulfils them. `plausible` is an assumption; `proposed` may be wrong. These distinctions travel with MCP results.

## Creation flow

1. Call `list_readers` and `search_stories` to check the reader and potential overlap.
2. Call `create_user_story` with `domain` and `story`. Keep `createPullRequest` omitted or `false`.
3. The response contains the exact YAML, source commit and a preview token valid for fifteen minutes in this server process. Show that YAML to the user before publishing it. Confirm that the chosen id was never used for a deleted story, and that the public text contains no private information. Keep `need: plausible` and `importance: secondary` unless the user requests otherwise.
4. If the user approves, call again with identical story fields, the returned `previewToken`, and `createPullRequest: true`.
5. The server re-fetches main. Changed input or a changed source commit invalidates the preview. Otherwise it creates a branch, appends the YAML with GitHub's expected blob SHA, and opens a pull request against main.

Writing must also be enabled in the server environment:

```text
CHAP_STORIES_ALLOW_WRITES=true
GITHUB_TOKEN=<provided through the client's secret store>
```

Use a fine-grained GitHub token restricted to `dhis2-chap/user-stories`, with Contents and Pull requests write permissions, subject to organisation policy. It is never sent to the frontend. Repository and branch destination cannot be chosen through a tool argument.

The server does not commit to main, merge pull requests, rewrite existing stories, or delete anything. A preview token is consumed before the first mutation. If an operation fails partway through, the error names the branch and the stage; inspect the branch and any pull request before retrying. The server does not repeat writes automatically.

Validation covers the source schema, stable-id shape, existing-id collisions, valid reader references, one-sentence goals, required evidence notes, and required starting points/outcomes for primary current stories. It appends to ordinary block-style YAML without rewriting the existing stories. Empty or flow-style lists are updated through the YAML document editor, preserving existing values and comments while serializing the list again. It cannot prove that an id was never used and later deleted, verify observational claims, or decide whether a story duplicates an existing need. Those remain review questions. The upstream `check_stories.py` and repository CI remain authoritative; the MCP does not execute downloaded Python code.

## Hosting next

The static viewer can be shared independently of this local MCP. A remote MCP would require a separately deployed Streamable HTTP service, authenticated clients and per-user GitHub authorisation for writes. Do not expose this stdio process through an unauthenticated HTTP adapter with a shared write token. [The hosting note](hosting.md) describes the Sandbox split.

## Verification

Run `pnpm exec tsx --test mcp/*.test.ts`. Tests cover search/filter semantics, validation, previews that make no writes, required write opt-in, preview matching and consumption, changed-source rejection, explicit offline fallback, coherent GitHub reads, optimistic branch writes, conflict handling, and a real stdio client/server handshake. GitHub mutations are mocked; no real story or pull request is created by the tests.

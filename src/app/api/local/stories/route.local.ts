// The write endpoint of `pnpm editor`. The `.local.ts` name keeps it out of every
// other mode: next.config.ts adds that extension only when STORIES_DIR is set.
import { applyEdit, Refused, type EditRequest } from "@/lib/local-stories";

function reply(status: number, body: unknown) {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

/**
 * Only this machine's own page may write: the server listens on 127.0.0.1, and
 * the Host, Origin and content-type checks stop other sites and DNS rebinding.
 */
function fromLocalPage(request: Request): boolean {
  const host = request.headers.get("host") ?? "";
  const hostname = host.replace(/:\d+$/, "");
  const origin = request.headers.get("origin");
  const site = request.headers.get("sec-fetch-site");
  return (
    (hostname === "127.0.0.1" || hostname === "localhost") &&
    origin === `http://${host}` &&
    (site === null || site === "same-origin") &&
    request.headers.get("content-type")?.split(";")[0].trim() ===
      "application/json"
  );
}

function asRequest(body: unknown): EditRequest {
  if (!body || typeof body !== "object")
    throw new Refused(["the request is not an object"]);
  const value = body as Record<string, unknown>;
  if (value.action === "delete" && typeof value.id === "string") {
    return { action: "delete", id: value.id, base: value.base };
  }
  if (
    value.action === "save" &&
    typeof value.file === "string" &&
    value.story &&
    typeof value.story === "object" &&
    !Array.isArray(value.story) &&
    (value.originalId === undefined || typeof value.originalId === "string")
  ) {
    return {
      action: "save",
      file: value.file,
      originalId: value.originalId,
      base: value.base,
      story: value.story as Record<string, unknown>,
    };
  }
  throw new Refused(["the request is not a save or a delete"]);
}

export async function POST(request: Request) {
  const dir = process.env.STORIES_DIR;
  if (!dir) return reply(404, { errors: ["not found"] });
  if (!fromLocalPage(request))
    return reply(403, { errors: ["only the local page may write"] });
  try {
    await applyEdit(dir, asRequest(await request.json()));
    return reply(200, { ok: true });
  } catch (error) {
    if (error instanceof Refused) return reply(400, { errors: error.errors });
    return reply(400, {
      errors: [
        `could not save: ${error instanceof Error ? error.message : String(error)}`,
      ],
    });
  }
}

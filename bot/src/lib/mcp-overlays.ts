import "server-only";
import { McpToolError } from "./demo-video";
import { createOverlay, deleteOverlay, listOverlays, prepareOverlayUpload, updateOverlay } from "./overlays";

/**
 * Video bezaklari (overlay) MCP orqali - botdagi «Bezaklar» bo'limi bilan bir xil funksiyalar (bir xil tekshiruvlar).
 * Rasm MCP ulanishidan o'tmaydi: request_overlay_upload havola beradi, Claude Code faylni curl bilan PUT qiladi, keyin add_overlay.
 */
type Json = Record<string, unknown>;
type Run = <T>(fn: () => Promise<T>) => Promise<T>;
const obj = (properties: Json, required: string[] = []) => ({ type: "object", properties, required, additionalProperties: false });
const s = (description: string, extra: Json = {}) => ({ type: "string", description, ...extra });
const RW = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false };
const POS = { type: "string", enum: ["top-left", "top-right", "bottom-left", "bottom-right"], description: "Corner of the frame the decoration sits in for the whole video" };
const SIZE = { type: "integer", minimum: 10, maximum: 60, description: "Decoration width as % of the frame's shorter side (same look in 16:9 and 9:16). Default 38" };
const PROMPT = s("2-3 lines for the video editor: mood, accent colours, what to emphasise. Keeping the decoration's corner empty is added automatically", { maxLength: 600 });

export const OVERLAY_TOOLS = [
  {
    name: "list_overlays", title: "List video decorations",
    description: "This channel's video decorations (overlays): transparent PNG/WebP images shown in one corner of the whole video, with id, name, corner, size, prompt and image URL. Use the id as overlay in add_topics / update_topics.",
    inputSchema: obj({}), annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: "request_overlay_upload", title: "Get an upload link for a decoration image",
    description: "Step 1 of adding a decoration: returns a single-use HTTPS upload link (PUT) and a path for one transparent PNG or WebP (max 10 MB). Upload the file with the returned curl line, then call add_overlay with the path.",
    inputSchema: obj({ filename: s("File name with .png or .webp extension"), size_bytes: { type: "integer", minimum: 1, description: "File size in bytes" } }, ["filename", "size_bytes"]),
    annotations: RW,
  },
  {
    name: "add_overlay", title: "Add a video decoration",
    description: "Step 2: saves the uploaded image as a decoration of this channel. It is not used anywhere until a topic selects it (overlay in add_topics / update_topics). The editor keeps that corner free so content never collides with it.",
    inputSchema: obj({ path: s("path returned by request_overlay_upload"), name: s("Short name, e.g. 'New Year 2027'", { maxLength: 60 }), position: POS, size: SIZE, prompt: PROMPT }, ["path", "name"]),
    annotations: RW,
  },
  {
    name: "update_overlay", title: "Change a video decoration",
    description: "Changes the name, corner, size or prompt of a decoration. Topics whose video is not made yet pick up the change; finished videos stay as they are.",
    inputSchema: obj({ id: s("Decoration id from list_overlays"), name: s("New name", { maxLength: 60 }), position: POS, size: SIZE, prompt: PROMPT }, ["id"]),
    annotations: { ...RW, idempotentHint: true },
  },
  {
    name: "delete_overlay", title: "Delete a video decoration",
    description: "Deletes a decoration and its image. Topics whose video is not made yet are made without it; finished videos are not changed. Only when the user asked; needs confirm: true.",
    inputSchema: obj({ id: s("Decoration id from list_overlays"), confirm: { type: "boolean", const: true, description: "Must be true: the user asked to delete it" } }, ["id", "confirm"]),
    annotations: { ...RW, destructiveHint: true, idempotentHint: true },
  },
] as const;

const db = (f: (a: Json) => Promise<unknown>) => (a: Json, run: Run) => run(() => f(a));
const wrap = (f: (a: Json) => Promise<unknown>) => db(async (a) => {
  try { return await f(a); } catch (e) { throw e instanceof McpToolError ? e : new McpToolError(e instanceof Error ? e.message : String(e)); }
});

async function requestUpload(a: Json) {
  const filename = String(a.filename ?? "").trim();
  const r = await prepareOverlayUpload({ filename, size: Number(a.size_bytes) });
  const type = /\.webp$/i.test(filename) ? "image/webp" : "image/png";
  return {
    path: r.path, upload_url: r.uploadUrl, method: "PUT", content_type: type,
    curl: `curl -sS -X PUT -H "Content-Type: ${type}" --data-binary @"${filename.replace(/"/g, "")}" "${r.uploadUrl}"`,
    note: "Upload the file with an HTTP PUT of the raw bytes (the curl line does that), then call add_overlay with this path. The link is single-use.",
  };
}

export const OVERLAY_HANDLERS: Record<string, (a: Json, run: Run) => Promise<unknown>> = {
  list_overlays: wrap(() => listOverlays()),
  request_overlay_upload: wrap(requestUpload),
  add_overlay: wrap((a) => createOverlay(a)),
  update_overlay: wrap((a) => updateOverlay(a)),
  delete_overlay: wrap((a) => deleteOverlay(a)),
};

import { handleApiRequest } from "./api.mjs";
import { callerKind, runWithMindbodyUsage } from "./mindbodyUsage.mjs";

export default async function vercelApiHandler(request, response) {
  const route = new URL(request.url || "/", "http://localhost").pathname;
  const handled = await runWithMindbodyUsage(route, callerKind(request), () => handleApiRequest(request, response));

  if (!handled && !response.headersSent) {
    response.statusCode = 404;
    response.end("Not found");
  }
}

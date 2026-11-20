import { handleAvatarRequest } from "./avatar-route";
import type { WorkerEnv } from "./bindings";
import { handleGenieRequest } from "./genie-route";

// Spec: ai-edit-pipeline, task 1.6. The Worker serves two paths. Everything else is 404.
const GENIE_PATH = "/api/genie";
const AVATAR_PATH = "/api/avatar";
export default {
  fetch(request: Request, env: WorkerEnv): Promise<Response> {
    const { pathname } = new URL(request.url);
    if (pathname === GENIE_PATH) return handleGenieRequest(request, env);
    if (pathname === AVATAR_PATH) return handleAvatarRequest(request, env);
    return Promise.resolve(new Response(null, { status: 404 }));
  },
};

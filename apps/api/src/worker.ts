import type { GenieEnv } from "./bindings";
import { handleGenieRequest } from "./genie-route";

// Spec: ai-edit-pipeline, task 1.6. The Worker serves one path. Everything else is 404.
const GENIE_PATH = "/api/genie";

export default {
  fetch(request: Request, env: GenieEnv): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname !== GENIE_PATH) {
      return Promise.resolve(new Response(null, { status: 404 }));
    }
    return handleGenieRequest(request, env);
  },
};

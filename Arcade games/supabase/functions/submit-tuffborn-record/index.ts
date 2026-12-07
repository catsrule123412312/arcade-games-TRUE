import { createHandler } from "./handler.mjs";

const handler = createHandler();

Deno.serve(handler);

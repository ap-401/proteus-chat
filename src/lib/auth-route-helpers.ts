/**
 * Convenience re-exports for route handlers. Keeping these in one module makes
 * route files small and keeps auth/error behavior consistent (Gate I).
 */
export { authenticate } from "@/lib/auth";
export { route, toErrorBody } from "@/lib/errors";
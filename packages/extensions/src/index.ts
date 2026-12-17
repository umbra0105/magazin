export * from "./hook-points";
export {
  applyFilter,
  dispatchEvent,
  DEFAULT_EVENT_TIMEOUT_MS,
  DEFAULT_FILTER_BUDGET_MS,
} from "./dispatch";
export type { DispatchResult, HandlerResult, HandlerOutcome } from "./dispatch";
export { loadExtensions, DEFAULT_REGISTER_TIMEOUT_MS } from "./loader";
export type { ExtensionApi, LoadOptions } from "./loader";
export {
  parseManifest,
  manifestSchema,
  RESERVED_FOLDERS,
  EXTENSION_NAME_PATTERN,
} from "./manifest";
export type { ExtensionManifest } from "./manifest";
export {
  extensionsState,
  installExtensions,
  resetExtensionsForTests,
  hasAnyExtension,
  isExtensionRuntimeError,
  MAX_CONSECUTIVE_FAILURES,
} from "./registry";
export type {
  EventRegistration,
  FilterRegistration,
  DisabledExtension,
  DisableCode,
  LoadedExtension,
  LoadReport,
} from "./registry";
export { hasSensitiveKey } from "./guard";
export { bootExtensions } from "./boot";
export type { BootOptions } from "./boot";

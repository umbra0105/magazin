import { DomainError } from "@ecom/shared";
import { unzipSync } from "fflate";
import {
  MANIFEST_NAME,
  MAX_ENTRY_BYTES,
  MAX_MANIFEST_BYTES,
  MAX_PACKAGE_ENTRIES,
  MAX_UNPACKED_BYTES,
  MEDIA_ENTRY_PATTERN,
  manifestSchema,
  type PackageManifest,
} from "./format";

/** O problemă a pachetului, cu mesaj pentru administrator. */
export class ContentPackageError extends DomainError {
  constructor(
    message: string,
    readonly problems: readonly string[] = [],
  ) {
    super("CMS_PACKAGE_INVALID", message);
  }
}

const UNREADABLE = "Fișierul nu este un pachet de conținut care se poate citi.";

export interface ReadPackage {
  manifest: PackageManifest;
  files: ReadonlyMap<string, Uint8Array>;
}

/**
 * Citește arhiva în memorie, fără să scrie nimic pe disc. Doar `manifest.json` și `media/<nume>` se decomprimă, cu limite
 * de număr și de mărime verificate înainte de decomprimare (o arhivă umflată sau cu căi de traversare se respinge).
 */
export function readContentPackage(bytes: Uint8Array): ReadPackage {
  let entries = 0;
  let total = 0;
  let unpacked: Record<string, Uint8Array>;
  try {
    unpacked = unzipSync(bytes, {
      filter: (file) => {
        entries += 1;
        if (entries > MAX_PACKAGE_ENTRIES)
          throw new ContentPackageError("Pachetul are prea multe fișiere.");
        if (file.name.endsWith("/")) return false;
        const manifest = file.name === MANIFEST_NAME;
        if (!manifest && !MEDIA_ENTRY_PATTERN.test(file.name))
          throw new ContentPackageError("Pachetul conține fișiere cu nume nepermise.");
        total += file.originalSize;
        if (
          file.originalSize > (manifest ? MAX_MANIFEST_BYTES : MAX_ENTRY_BYTES) ||
          total > MAX_UNPACKED_BYTES
        )
          throw new ContentPackageError("Pachetul conține fișiere prea mari.");
        return true;
      },
    });
  } catch (error) {
    if (error instanceof ContentPackageError) throw error;
    throw new ContentPackageError(UNREADABLE);
  }
  const raw = unpacked[MANIFEST_NAME];
  if (!raw) throw new ContentPackageError(UNREADABLE);
  let json: unknown;
  try {
    json = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(raw));
  } catch {
    throw new ContentPackageError(UNREADABLE);
  }
  const parsed = manifestSchema.safeParse(json);
  if (!parsed.success) {
    throw new ContentPackageError(
      "Pachetul nu are forma așteptată.",
      parsed.error.issues.slice(0, 10).map((issue) => `${issue.path.join(".")}: ${issue.message}`),
    );
  }
  return { manifest: parsed.data, files: new Map(Object.entries(unpacked)) };
}

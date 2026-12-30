/**
 * Next 15.5 lasă în afara manifestului componentele de client dintr-un modul concatenat cu id-ul 0
 * (`flight-manifest-plugin.js`: `if (concatenatedModId)`, iar 0 e tratat ca «lipsă»). Id-urile de modul diferă de la o
 * construire la alta, deci din când în când o construire punea o componentă în modulul 0, iar paginile care o foloseau
 * răspundeau 500: «Could not find the module … in the React Client Manifest». Aceeași verificare există și pentru maparea
 * folosită la randarea pe server (`flight-client-entry-plugin.js`: `if (modId)`).
 *
 * Aici id-ul 0 se declară ocupat înainte de împărțirea id-urilor, deci niciun modul nu îl primește. De scos doar după o
 * versiune de Next care compară id-ul cu `null`, nu îl tratează ca adevărat sau fals.
 */
const NAME = "ReserveModuleIdZeroPlugin";

interface ModuleIdCompilation {
  usedModuleIds: Set<number | string> | null;
  hooks: { beforeModuleIds: { tap(name: string, run: () => void): void } };
}

interface ModuleIdCompiler {
  hooks: {
    thisCompilation: { tap(name: string, run: (compilation: ModuleIdCompilation) => void): void };
  };
}

export class ReserveModuleIdZeroPlugin {
  apply(compiler: ModuleIdCompiler): void {
    compiler.hooks.thisCompilation.tap(NAME, (compilation) => {
      compilation.hooks.beforeModuleIds.tap(NAME, () => {
        compilation.usedModuleIds = new Set([...(compilation.usedModuleIds ?? []), 0]);
      });
    });
  }
}

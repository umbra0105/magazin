/**
 * Instrucțiunile pachetului pentru un începător (mini-faza `ghid-instalare`): fiecare comandă spune unde se rulează, capitolul
 * la care trimite `install.sh` există, iar comenzile folosesc scripturi și opțiuni care există.
 */
import { describe, expect, it } from "vitest";
import { read } from "../support/repo-files";

const text = read("docs/package/instructiuni.sablon.txt");
const lines = text.split(/\r?\n/);

const PLACES = /^(PE CALCULATORUL TĂU|PE SERVER|DE ADĂUGAT ÎN DNS|DE SCRIS ÎN ADMINISTRARE)\b.*:$/;

/** Blocurile de linii cu patru spații, fiecare cu rândul care spune unde se folosesc. */
function blocks(): Array<{ place: string; command: string; line: number }> {
  const found: Array<{ place: string; command: string; line: number }> = [];
  let place = "";
  let inBlock = false;
  lines.forEach((line, index) => {
    // un bloc începe după un rând gol; continuarea indentată a unei liste nu e o comandă
    inBlock = /^ {4}\S/.test(line) && (inBlock || lines[index - 1]?.trim() === "");
    if (inBlock) found.push({ place, command: line.trim(), line: index + 1 });
    else if (line.trim() !== "") place = line.trim();
  });
  return found;
}

describe("instrucțiunile: fiecare comandă spune unde se rulează", () => {
  it("niciun bloc fără «PE CALCULATORUL TĂU» sau «PE SERVER» deasupra", () => {
    const orphans = blocks().filter((block) => !PLACES.test(block.place));
    expect(orphans).toEqual([]);
    expect(blocks().length).toBeGreaterThan(40);
  });

  it("comenzile de Windows nu sunt puse pe server și invers", () => {
    const wrong = blocks().filter((block) => {
      const windows = /^(scp |ssh |ssh-|nslookup |Get-Content )/.test(block.command);
      const linux = /^(bash |docker |apt |cd ~|crontab |grep |df |tail |ls |cp |rm |reboot)/.test(
        block.command,
      );
      return (
        (windows && !block.place.startsWith("PE CALCULATORUL TĂU")) ||
        (linux && !block.place.startsWith("PE SERVER"))
      );
    });
    expect(wrong).toEqual([]);
  });

  it("opțiunile scripturilor din instrucțiuni există", () => {
    for (const { command } of blocks()) {
      const match = /(?:bash |\/)(?:scripts\/)?([a-z-]+\.sh)\b(.*)$/.exec(command);
      if (!match) continue;
      const source = read(`scripts/${match[1]}`);
      for (const option of (match[2] ?? "").match(/--[a-z-]+/g) ?? []) {
        expect(source, `${match[1]} ${option}`).toContain(option);
      }
    }
  });
});

describe("instrucțiunile: prezentarea de la început", () => {
  const start = lines.indexOf("DESPRE ACEST PACHET");
  const end = lines.findIndex((line) => line.startsWith("Citește întâi capitolul 0."));
  const section = lines.slice(start, end);

  it("«Despre acest pachet» stă după titlu și înaintea îndemnului de a începe, fără număr de capitol", () => {
    expect(start).toBeGreaterThan(0);
    expect(end).toBeGreaterThan(start);
    for (const heading of ["CE ESTE", "CE POATE FACE", "CUM ARATĂ", "CUM ESTE CONSTRUIT"]) {
      expect(section).toContain(heading);
    }
    expect(section.filter((line) => /^\s*\d+\. /.test(line))).toEqual([]);
    expect(text).toContain("  -  Despre acest pachet (chiar la început)");
  });

  it("nicio linie din secțiune nu începe cu patru spații (ar fi luată drept comandă)", () => {
    expect(section.filter((line) => /^( {4}|\t)/.test(line))).toEqual([]);
  });
});

describe("instrucțiunile: ce trebuie să conțină", () => {
  it("capitolul la care trimite install.sh există", () => {
    expect(read("scripts/install.sh")).toContain("«Instalarea nu se poate relua»");
    expect(text).toMatch(/^17\. INSTALAREA NU SE POATE RELUA$/m);
  });

  it.each([
    "PAROLA NU SE VEDE",
    "Windows 10 și Windows 11",
    "scrii exit",
    "Ubuntu 24.04",
    "NU alege ARM",
    "FĂRĂ reinstalare",
    "22, 80 și",
    "587",
    "SSH keys",
    "Tip CNAME    Nume: www",
    "DOAR cu domeniul mutat în",
    "nu au putut fi verificate",
  ])("spune «%s»", (phrase) => {
    expect(text).toContain(phrase);
  });

  it("fără date reale: doar adrese de exemplu și locuri de completat", () => {
    expect(text).not.toMatch(/\b\d{1,3}(\.\d{1,3}){3}\b(?<!203\.0\.113\.10)/);
    expect(text).not.toMatch(/[a-z0-9]@(gmail|yahoo|outlook)\./i);
  });
});

describe("după instalare se ajunge în administrare, nu în contul de client", () => {
  it("mesajul de la final și butonul din asistent duc la /admin", () => {
    expect(read("scripts/install.sh")).toContain('Administrare: $APP_URL/admin"');
    expect(read("apps/web/src/components/install/install-wizard.tsx")).toContain(
      'href="/autentificare?next=%2Fadmin"',
    );
    expect(text).toContain("https://DOMENIUL/admin");
    expect(text).not.toContain("DOMENIUL/autentificare");
  });
});

describe("mesajele scripturilor trimit la ceva ce cumpărătorul are", () => {
  it("revenirea eșuată din update.sh trimite la capitolul din instrucțiuni", () => {
    expect(read("scripts/update.sh")).toContain("«Revenirea automată a eșuat»");
    expect(text).toContain("REVENIREA AUTOMATĂ A EȘUAT");
  });
});

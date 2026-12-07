import { describe, expect, it } from "vitest";
import { scrubInviteToken } from "./invite-scrub";

describe("jetonul invitației nu pleacă în rapoartele de erori", () => {
  const token = "Zk3_abcDEF-1234567890abcDEF-1234567890abcDE";

  it("se maschează oriunde apare adresa invitației", () => {
    const event = scrubInviteToken({
      transaction: `GET /admin/invitatie/${token}`,
      request: {
        url: `https://magazin.test/admin/invitatie/${token}?x=1`,
        headers: { referer: `https://magazin.test/admin/invitatie/${token}` },
      },
      breadcrumbs: [{ data: { url: `/admin/invitatie/${token}` } }],
    });
    expect(JSON.stringify(event)).not.toContain(token);
    expect(event.request.url).toBe("https://magazin.test/admin/invitatie/[jeton]?x=1");
  });

  it("restul evenimentului rămâne neschimbat", () => {
    const event = { message: "ceva", request: { url: "/admin/produse/abc" } };
    expect(scrubInviteToken(event)).toEqual(event);
  });
});

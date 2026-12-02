import { describe, expect, it, vi } from "vitest";
import { BLOG_JOB_SCHEDULE, createBlogPublishRun } from "./blog-jobs";

/** Jobul programării articolelor (Faza 16c): invalidează conținutul doar când a trecut ceva la «publicat». */
describe("jobul articolelor programate", () => {
  it("fără nimic ajuns la termen nu invalidează nimic", async () => {
    const invalidate = vi.fn(async () => undefined);
    const run = createBlogPublishRun(async () => 0, invalidate);
    expect(await run()).toEqual({ published: 0 });
    expect(invalidate).not.toHaveBeenCalled();
  });

  it("după o trecere la «publicat» invalidează eticheta conținutului", async () => {
    const invalidate = vi.fn(async () => undefined);
    const run = createBlogPublishRun(async () => 2, invalidate);
    expect(await run()).toEqual({ published: 2 });
    expect(invalidate).toHaveBeenCalledWith(["cms"]);
  });

  it("rulează cel puțin o dată pe minut", () => {
    expect(BLOG_JOB_SCHEDULE.everyMs).toBeLessThanOrEqual(60_000);
  });
});

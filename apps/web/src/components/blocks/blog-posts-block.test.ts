import { createElement, type ReactNode } from "react";
import { prerender } from "react-dom/static.edge";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { BlockData } from "@ecom/core";
import type { BlockContext } from "./block-context";

/**
 * Blocul «Din blog» (Faza 16c): cu flag-ul `blog` oprit sau fără niciun articol nu desenează nimic și nu produce eroare;
 * altfel arată ultimele articole date de cititorul public al blogului, cu titluri sub titlul secțiunii.
 */
const blog = vi.hoisted(() => ({ enabled: vi.fn(), latest: vi.fn() }));

vi.mock("@/lib/blog", () => ({
  blogEnabled: blog.enabled,
  latestBlogPosts: blog.latest,
  blogDateFormatter: async () => (iso: string) => iso.slice(0, 10),
}));

const context = {
  chrome: { storeName: "Magazin", tagline: "", menu: [] },
  format: { currency: "RON", locale: "ro-RO", timezone: "Europe/Bucharest" },
  images: {},
} as unknown as BlockContext;

const data: BlockData<"blogPosts"> = { title: "Din blog", text: "", count: 3 };

const post = (n: number) => ({
  id: `p${n}`,
  slug: `articol-${n}`,
  title: `Articolul ${n}`,
  excerpt: "Pe scurt",
  authorName: "Redacția",
  date: new Date(Date.now() - n * 86_400_000).toISOString(),
  cover: null,
  category: null,
});

async function html(node: ReactNode): Promise<string> {
  const { prelude } = await prerender(node);
  return new Response(prelude).text();
}

const render = async () => {
  const { BlogPostsBlock } = await import("./blog-posts-block");
  return html(createElement(BlogPostsBlock, { data, context, first: false, isPageHeading: false }));
};

beforeAll(async () => {
  await import("./blog-posts-block");
}, 60_000);

beforeEach(() => {
  blog.enabled.mockReset().mockResolvedValue(true);
  blog.latest.mockReset().mockResolvedValue([post(1), post(2)]);
});

describe("blocul «Din blog»", () => {
  it("cu blogul oprit nu desenează nimic și nu citește articole", async () => {
    blog.enabled.mockResolvedValue(false);
    expect(await render()).toBe("");
    expect(blog.latest).not.toHaveBeenCalled();
  });

  it("fără articole sau cu o eroare de citire nu desenează nimic", async () => {
    blog.latest.mockResolvedValue([]);
    expect(await render()).toBe("");
    blog.latest.mockRejectedValue(new Error("bază oprită"));
    expect(await render()).toBe("");
  });

  it("arată articolele cerute, cu legături, fără un al doilea h1", async () => {
    const out = await render();
    expect(blog.latest).toHaveBeenCalledWith(3);
    expect(out).toContain('href="/blog/articol-1"');
    expect(out).toContain('href="/blog/articol-2"');
    expect(out).toContain('href="/blog"');
    expect(out).toMatch(/<h3[^>]*>/);
    expect(out).not.toContain("<h1");
  });
});

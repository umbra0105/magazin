/** Atributele unei legături din meniul editabil: externă sau «în filă nouă» primește `rel="noopener noreferrer"`. */
export const extraLinkProps = (link: {
  href: string;
  external: boolean;
  openInNewTab: boolean;
}) => ({
  href: link.href,
  ...(link.openInNewTab ? { target: "_blank" as const } : {}),
  ...(link.external || link.openInNewTab ? { rel: "noopener noreferrer" } : {}),
});

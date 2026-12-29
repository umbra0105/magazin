import { Children, cloneElement, isValidElement, type ReactNode } from "react";

type Props = { id?: string; htmlFor?: string; placeholder?: string; children?: ReactNode };

/**
 * Pe telefon eticheta căutării e ascunsă vizual, deci câmpul ar părea gol: câmpul fără text ajutător îl primește din propria
 * etichetă (`<label htmlFor>` cu `id`-ul lui). Un câmp care are deja `placeholder` rămâne cu al lui.
 */
export function withSearchPlaceholder(search: ReactNode): ReactNode {
  const labels = new Map<string, string>();
  const collect = (node: ReactNode): void => {
    Children.forEach(node, (child) => {
      if (!isValidElement<Props>(child)) return;
      const { htmlFor, children } = child.props;
      if (htmlFor && typeof children === "string") labels.set(htmlFor, children);
      else collect(children);
    });
  };
  collect(search);
  if (labels.size === 0) return search;
  const apply = (node: ReactNode): ReactNode =>
    Children.map(node, (child) => {
      if (!isValidElement<Props>(child)) return child;
      const { id, placeholder, children, htmlFor } = child.props;
      const text = id ? labels.get(id) : undefined;
      if (text && !placeholder) return cloneElement(child, { placeholder: text });
      if (htmlFor || children === undefined || typeof children === "string") return child;
      return cloneElement(child, { children: apply(children) });
    });
  return apply(search);
}

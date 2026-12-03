"use client";

import {
  describeChosenProducts,
  searchChosenProducts,
} from "@/app/(admin)/admin/continut/pagini/actions";
import { ProductPicker } from "@/components/admin/product-picker";
import { FieldError, errorProps } from "./field-error";
import type { FieldControlProps } from "./field-types";

/** Produsele alese manual ale unui bloc «Produse»: selectorul comun, cu acțiunile paginilor de conținut. */
export function ProductsField({
  id,
  path,
  label,
  hint,
  value,
  onChange,
  errors,
  env,
  spec,
}: FieldControlProps) {
  return (
    <ProductPicker
      id={id}
      label={label}
      hint={hint}
      selected={Array.isArray(value) ? (value as string[]) : []}
      max={spec.kind === "products" ? spec.max : 0}
      canWrite={env.canWrite}
      onChange={onChange}
      search={(q) => searchChosenProducts({ q })}
      describe={(ids) => describeChosenProducts({ ids })}
      error={<FieldError errors={errors} path={path} />}
      groupProps={errorProps(errors, path)}
    />
  );
}

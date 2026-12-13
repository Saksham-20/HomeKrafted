import { ScrollRail } from "@/components/ui/ScrollRail";
import type { Product } from "@/lib/types";
import { ProductGridCard } from "./ProductGridCard";
import styles from "./SimilarProducts.module.css";

export interface SimilarProductsProps {
  products: Product[];
  /** vendorId → maker name. */
  makerNames: Record<string, string>;
}

/** "More like this" under a product (`lib/similar-products.ts`). Drawn with two or more, never as a lone card. */
export function SimilarProducts({ products, makerNames }: SimilarProductsProps) {
  if (products.length < 2) return null;
  return (
    <section className="container" aria-labelledby="pp-similar-title">
      <h2 id="pp-similar-title" className={styles.title}>
        More like this
      </h2>
      <ScrollRail label="similar products" className={styles.rail}>
        {products.map((product) => (
          <div key={product.id} className={styles.item}>
            <ProductGridCard
              product={product}
              makerName={makerNames[product.vendorId] ?? ""}
              href={`/product/${product.slug}`}
            />
          </div>
        ))}
      </ScrollRail>
    </section>
  );
}

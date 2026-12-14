declare module "anonmotion/jsx-runtime" {
  import type { BaseElementProps, ImageProps } from "anonmotion";

  export namespace JSX {
    type Element = any;
    interface IntrinsicAttributes { key?: string | number; }
    interface IntrinsicElements {
      div: BaseElementProps;
      section: BaseElementProps;
      main: BaseElementProps;
      article: BaseElementProps;
      header: BaseElementProps;
      footer: BaseElementProps;
      nav: BaseElementProps;
      aside: BaseElementProps;
      span: BaseElementProps;
      p: BaseElementProps;
      label: BaseElementProps;
      code: BaseElementProps;
      pre: BaseElementProps;
      h1: BaseElementProps;
      h2: BaseElementProps;
      h3: BaseElementProps;
      h4: BaseElementProps;
      h5: BaseElementProps;
      h6: BaseElementProps;
      strong: BaseElementProps;
      b: BaseElementProps;
      em: BaseElementProps;
      i: BaseElementProps;
      br: { key?: string | number };
      img: ImageProps;
      [elemName: string]: any;
    }
    interface ElementChildrenAttribute { children: {}; }
  }
  export const Fragment: string;
  export function jsx(type: any, props: any, key?: string | number): any;
  export const jsxs: typeof jsx;
  export const jsxDEV: typeof jsx;
}

declare module "anonmotion/jsx-dev-runtime" { export * from "anonmotion/jsx-runtime"; }

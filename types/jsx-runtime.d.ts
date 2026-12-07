declare module "@anonmotion/jsx-runtime" {
  export namespace JSX {
    type Element = any;
    interface IntrinsicAttributes { key?: string | number; }
    interface IntrinsicElements { [elemName: string]: any; }
    interface ElementChildrenAttribute { children: {}; }
  }
  export const Fragment: string;
  export function jsx(type: any, props: any, key?: string | number): any;
  export const jsxs: typeof jsx;
  export const jsxDEV: typeof jsx;
}

declare module "anonmotion/jsx-runtime" { export * from "@anonmotion/jsx-runtime"; }
declare module "@anonmotion/jsx-dev-runtime" { export * from "@anonmotion/jsx-runtime"; }
declare module "anonmotion/jsx-dev-runtime" { export * from "@anonmotion/jsx-runtime"; }
declare module "anon:jsx-runtime" { export * from "@anonmotion/jsx-runtime"; }

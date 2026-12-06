export const Fragment = "__Fragment";

export function jsx(type: any, props: any, key?: string | number) {
  let k = key;
  if (k === undefined && props && props.key !== undefined) {
    k = props.key;
  }
  return {
    $$am: true,
    type,
    props: props || null,
    key: k,
  };
}

export const jsxs = jsx;
export const jsxDEV = jsx;

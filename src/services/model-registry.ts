export type Tier = "lite" | "full";
export const models = {
  lite: {
    key: "tilawa-v2-lite-c16-l128-int8@1/model.onnx",
    name: "lite-1.onnx",
    bytes: 24684101,
    sha: "46a9eb19dd20174dd7236364202f98d6f35027c6aba9e1c550d4ad69f34557af",
    url: "https://github.com/yazinsai/tilawa/releases/download/models-v2/tilawa-v2-lite-c16-l128-int8-1.onnx",
  },
  full: {
    key: "tilawa-v2-full-c16-l128-int8@1/model.onnx",
    name: "full-1.onnx",
    bytes: 67805289,
    sha: "755f72bd74d7a1867823ad1a5849c04439454a0fbf571713a49168a01c157f8a",
    url: "https://github.com/yazinsai/tilawa/releases/download/models-v2/tilawa-v2-full-c16-l128-int8-1.onnx",
  },
} as const;
export const reference = {
  key: "reference/ref-v3.json",
  name: "ref-v3.json",
  bytes: 8517218,
  sha: "e99a307aec4fd5d5d5bf8f3ad0d9dcb7f6f92c92f3e98c56a0ece874482d1c37",
  url: "https://raw.githubusercontent.com/YusufYacoobali/tilawa-ai/9ac9e4a01c4424718578d11804b57647273afbb3/packages/tilawa-core/assets/ref-v3.json",
} as const;
export const modelFiles = (tier: Tier) => [models[tier], reference] as const;
export const downloadSize = (tier: Tier) =>
  models[tier].bytes + reference.bytes;

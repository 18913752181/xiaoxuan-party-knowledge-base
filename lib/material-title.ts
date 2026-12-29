export function cleanMaterialTitle(title: string) {
  return title.trim().replace(/^(?:【小宣资料库】\s*)+/, "");
}

const internalDetailPattern = /占位符|待审|人工核对|人工核验|DeepSeek|人工智能|\bAI\b|检查过程|检查结果|辅助检查|生成过程|模型生成|自动生成|修改建议|内部提示|需替换|替换后使用/i;

/** Detail fields are public copy, never model-review notes or production instructions. */
export function publicDetailText(value: unknown, maximum = 3000) {
  if (typeof value !== "string") return "";
  const cleaned = value.trim().slice(0, maximum);
  return internalDetailPattern.test(cleaned) ? "" : cleaned;
}

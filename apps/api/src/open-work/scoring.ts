import { BadRequestException } from "@nestjs/common";

type Criterion = { id: string; maxScore: number; weight: number };
type Score = { criterionId: string; score: number };
type Fraction = { n: bigint; d: bigint };
const gcd = (a: bigint, b: bigint): bigint => b === 0n ? a : gcd(b, a % b);
function fraction(n: bigint, d: bigint): Fraction {
  const divisor = gcd(n, d);
  return { n: n / divisor, d: d / divisor };
}
function decimal(value: number): Fraction {
  const [mantissa, exponent = "0"] = String(value).split("e");
  const [whole, decimals = ""] = mantissa.split(".");
  const scale = decimals.length - Number(exponent);
  const digits = BigInt(whole + decimals);
  return scale >= 0 ? fraction(digits, 10n ** BigInt(scale)) : fraction(digits * 10n ** BigInt(-scale), 1n);
}
const add = (a: Fraction, b: Fraction) => fraction(a.n * b.d + b.n * a.d, a.d * b.d);
const mul = (a: Fraction, b: Fraction) => fraction(a.n * b.n, a.d * b.d);
const div = (a: Fraction, b: Fraction) => fraction(a.n * b.d, a.d * b.n);

/** Exact decimal arithmetic preserves the rubric oracle and half-up display. */
export function scoreOpenRubric(rubric: Criterion[], scores: Score[], requireComplete = false) {
  const invalid = () => { throw new BadRequestException({ code: "OPEN_RUBRIC_INVALID", message: "Invalid or incomplete criterion scores." }); };
  if (!rubric.length || new Set(rubric.map(c => c.id)).size !== rubric.length) invalid();
  if (rubric.some(c => !Number.isFinite(c.maxScore) || c.maxScore <= 0 || !Number.isFinite(c.weight) || c.weight <= 0)) invalid();
  if (new Set(scores.map(s => s.criterionId)).size !== scores.length) invalid();
  for (const s of scores) {
    const c = rubric.find(c => c.id === s.criterionId);
    if (!c || !Number.isFinite(s.score) || s.score < 0 || s.score > c.maxScore) invalid();
  }
  if (scores.length !== rubric.length) {
    if (requireComplete) invalid();
    return { totalRaw: null, displayTotal: null };
  }
  let weighted: Fraction = { n: 0n, d: 1n }, weight: Fraction = { n: 0n, d: 1n };
  for (const c of rubric) {
    weight = add(weight, decimal(c.weight));
    weighted = add(weighted, mul(decimal(c.weight), div(decimal(scores.find(s => s.criterionId === c.id)!.score), decimal(c.maxScore))));
  }
  const total = mul({ n: 100n, d: 1n }, div(weighted, weight));
  const hundredths = (total.n * 100n * 2n + total.d) / (total.d * 2n);
  return { totalRaw: Number(total.n) / Number(total.d), displayTotal: `${hundredths / 100n}.${String(hundredths % 100n).padStart(2, "0")}` };
}

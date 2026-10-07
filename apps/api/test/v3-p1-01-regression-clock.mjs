// Test-only clock: the legacy challenge contract seeds ISO week 40 of 2026.
// Do not import this helper in application runtime or real-provider checks.
const RealDate=globalThis.Date;
const now=RealDate.parse('2026-10-01T05:00:00.000Z');
globalThis.Date=class Date extends RealDate {
 constructor(...args){super(...(args.length?args:[now]))}
 static now(){return now}
};

// Run by the independently loaded Hermes bytecode check on Android.
(function () {
  const numbers = ["-1", "9007199254740993", "9223372036854775807"];
  const typed = new BigInt64Array(numbers.map((number) => BigInt(number)));
  const copy = new BigInt64Array(typed.buffer);
  if (
    copy.byteLength !== 24 ||
    numbers.some((number, i) => copy[i].toString() !== number)
  ) throw Error("Signed int64 values changed in Hermes");
  return "Hermes signed int64 passed";
})();

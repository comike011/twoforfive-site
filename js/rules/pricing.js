/** What an order pays, from the app's Pricing.swift: only good sandwiches count. */
export function bill(sandwiches, prices) {
  const good = sandwiches.filter((s) => s !== "noPay").length;
  const perfect = sandwiches.filter((s) => s === "perfect").length;
  return (
    Math.floor(good / 2) * prices.pair +
    (good % 2) * prices.single +
    perfect * prices.avgTipPerfect
  );
}

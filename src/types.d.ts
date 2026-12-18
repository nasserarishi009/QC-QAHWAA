declare module "moyasar-payment-form" {
  const Moyasar: { init: (config: Record<string, unknown>) => void; setAmount: (n: number) => void };
  export default Moyasar;
}

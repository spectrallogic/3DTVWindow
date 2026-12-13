declare module "selfsigned" {
  interface GeneratedPem {
    private: string;
    public: string;
    cert: string;
  }

  interface AltName {
    type: number;
    value?: string;
    ip?: string;
  }

  function generate(
    attrs: Array<{ name: string; value: string }>,
    options: {
      days?: number;
      keySize?: number;
      algorithm?: string;
      extensions?: Array<Record<string, unknown> | { name: string; altNames: AltName[] }>;
    },
  ): GeneratedPem;

  export default { generate };
}

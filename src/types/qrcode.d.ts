declare module "qrcode" {
  export function toDataURL(text: string, options?: unknown): Promise<string>;
  export function create(
    text: string,
    options?: { errorCorrectionLevel?: "L" | "M" | "Q" | "H" },
  ): {
    modules: {
      size: number;
      data: Uint8Array;
    };
  };
}

const FORMATS = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'itf'] as const;
type Detector = { detect(source: HTMLVideoElement): Promise<{ rawValue: string }[]> };
type NativeDetector = {
  new (options: { formats: readonly string[] }): Detector;
  getSupportedFormats(): Promise<string[]>;
};

/**
 * A barcode reader. Android Chrome has one built in. Everywhere else, including iPhones, it uses ZXing compiled to
 * WebAssembly, served from this site rather than a CDN.
 */
export async function createDetector(): Promise<Detector> {
  const native = (globalThis as { BarcodeDetector?: NativeDetector }).BarcodeDetector;
  if (native) {
    const supported = await native.getSupportedFormats().catch((): string[] => []);
    const formats = FORMATS.filter((f) => supported.includes(f));
    if (formats.includes('ean_13')) return new native({ formats });
  }
  const { BarcodeDetector, prepareZXingModule, ZXING_WASM_VERSION } = await import('barcode-detector/ponyfill');
  // The version is in the address so that an updated app never picks up an older copy kept for offline use
  const locateFile = () => `/zxing_reader.wasm?v=${ZXING_WASM_VERSION}`;
  prepareZXingModule({ overrides: { locateFile } });
  return new BarcodeDetector({ formats: [...FORMATS] });
}

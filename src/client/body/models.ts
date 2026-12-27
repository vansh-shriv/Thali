import { keepFinder, makeFinder } from './finder';

/**
 * The finder of this page. TensorFlow.js and the two models are files of this app, about 5 MB together, and nothing else
 * needs them. So they are only loaded when someone opens their photos, and the service worker keeps them after that. They
 * run on the device's graphics card. See `public/models/NOTICE.txt` for where the models come from.
 */
export const findBody = keepFinder(async () => {
  const [core, { loadGraphModel }, { MathBackendWebGL }] = await Promise.all([
    import('@tensorflow/tfjs-core'),
    import('@tensorflow/tfjs-converter'),
    import('@tensorflow/tfjs-backend-webgl'),
  ]);
  return makeFinder({ ...core, MathBackendWebGL }, (name) => loadGraphModel(`/models/1/${name}.json`));
});

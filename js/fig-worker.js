// The figure finder runs here, in the background, so the app never freezes while it loads or thinks.
/* global tf */
importScripts('../vendor/tf.min.js');

let model = null;
const ready = (async () => {
  let ok = false;
  try { ok = await tf.setBackend('webgl'); } catch (e) { ok = false; }
  if (!ok) { try { ok = await tf.setBackend('wasm'); } catch (e) { ok = false; } }
  if (!ok) await tf.setBackend('cpu');
  await tf.ready();
  model = await tf.loadGraphModel('../vendor/mobilenet/model.json');
  tf.tidy(() => { model.predict(tf.zeros([1, 224, 224, 3])); });
  return tf.getBackend();
})();

ready.then((backend) => postMessage({ type: 'ready', backend })).catch((err) => postMessage({ type: 'failed', error: String(err && err.message || err) }));

onmessage = async (e) => {
  const { id, images } = e.data || {};
  if (id == null) return;
  try {
    await ready;
    const out = [];
    for (const im of images) {
      const v = tf.tidy(() => {
        const t = tf.browser.fromPixels(im).toFloat().div(255).expandDims(0);
        const both = tf.concat([t, t.reverse(2)], 0); // the figure may face the other way
        return model.predict(both).mean(0);
      });
      const arr = await v.data(); v.dispose();
      let n = 0; for (const a of arr) n += a * a; n = Math.sqrt(n) || 1;
      out.push(Float32Array.from(arr, (a) => a / n));
    }
    postMessage({ type: 'done', id, out }, out.map((a) => a.buffer));
  } catch (err) {
    postMessage({ type: 'error', id, error: String(err && err.message || err) });
  }
};

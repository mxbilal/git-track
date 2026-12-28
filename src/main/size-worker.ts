import { parentPort } from 'node:worker_threads'
import { measure } from '../core/size'

const rest = new Int32Array(new SharedArrayBuffer(4))

parentPort!.on('message', (id: string) => {
  // Short rests keep the computer quick while millions of files are counted.
  parentPort!.postMessage({ id, size: measure(id, () => Atomics.wait(rest, 0, 0, 4)) })
})

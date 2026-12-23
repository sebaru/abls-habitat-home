const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

const cameraSource = fs.readFileSync(path.join(__dirname, '../public/js/camera.js'), 'utf8');
const homeSource = fs.readFileSync(path.join(__dirname, '../public/js/home.js'), 'utf8');

function setup (options = {})
 { const video = { id: 'idCamera_4', tagName: 'VIDEO', paused: true, attrs: {}, listeners: {},
                   setAttribute (name, value) { this.attrs[name] = value; },
                   addEventListener (name, callback) { this.listeners[name] = callback; },
                   removeAttribute (name) { delete this.attrs[name]; },
                   pause () { this.paused = true; },
                   load () {},
                   play () { this.paused = false; return Promise.resolve(); } };
   const status = { textContent: '', classes: new Set(['d-none']),
                    classList: { toggle (name, enabled) { enabled ? status.classes.add(name) : status.classes.delete(name); } } };
   const timers = new Map();
   const fetches = [];
   const mediaSources = [];
   let nextTimer = 1;
   const document = { getElementById: id => id === video.id ? video : id === video.id + '_status' ? status : null };
   const window = { MediaSource: options.MediaSource, ManagedMediaSource: options.ManagedMediaSource };
   const context = {
     window, document, Token: 'test-token', AbortController, Date, console: { log () {}, error () {} },
     URL: { createObjectURL: () => 'blob:camera', revokeObjectURL () {} },
     fetch: (url, request) =>
      { fetches.push({ url, request });
        return options.fetch ? options.fetch(url, request) : Promise.resolve({ ok: true, body: { getReader: options.getReader } });
      },
     setTimeout: (callback, delay) => { const id = nextTimer++; timers.set(id, { callback, delay }); return id; },
     clearTimeout: id => timers.delete(id)
   };
   vm.runInNewContext(cameraSource, context);
   return { context, video, status, timers, fetches, mediaSources };
 }

const flush = () => new Promise(resolve => setImmediate(resolve));

test('does not fetch an MP4 stream when the browser has no MediaSource', () =>
 { const app = setup();
   app.context.Camera_attacher_mp4(app.video, 'https://camera/stream.mp4', 4);
   assert.equal(app.fetches.length, 0);
   assert.equal(app.timers.size, 0);
   assert.match(app.status.textContent, /pas pris en charge/);
   assert.equal(app.status.classes.has('d-none'), false);
 });

test('uses ManagedMediaSource on iOS and releases the active stream when stopped', async () =>
 { class SourceBuffer
    { constructor () { this.listeners = {}; this.updating = false; this.appended = []; }
      addEventListener (name, callback) { this.listeners[name] = callback; }
      appendBuffer (chunk) { this.appended.push(chunk); queueMicrotask(() => this.listeners.updateend()); }
    }
   class ManagedMediaSource
    { constructor () { this.listeners = {}; this.readyState = 'open'; this.buffer = new SourceBuffer(); }
      static isTypeSupported () { return true; }
      addEventListener (name, callback) { this.listeners[name] = callback; }
      addSourceBuffer () { return this.buffer; }
      endOfStream () { this.readyState = 'ended'; }
    }
   let readCount = 0;
   const app = setup({ ManagedMediaSource,
                       getReader: () => ({ read: () =>
                        { readCount++;
                          return readCount === 1
                            ? Promise.resolve({ done: false, value: new Uint8Array([1, 2, 3]) })
                            : new Promise(() => {});
                        }, cancel: () => Promise.resolve() }) });
   app.context.URL.createObjectURL = source => { app.mediaSources.push(source); return 'blob:managed-camera'; };
   app.context.Camera_attacher_mp4(app.video, 'https://camera/stream.mp4', 4);
   await flush();
   assert.equal(app.fetches.length, 1);
   assert.equal(app.fetches[0].request.headers.Authorization, 'Bearer test-token');
   assert.equal(app.video.disableRemotePlayback, true);
   app.mediaSources[0].listeners.sourceopen();
   await flush();
   await flush();
   assert.equal(app.mediaSources[0].buffer.appended.length, 1);
   assert.equal(app.video.paused, false);
   assert.equal(app.status.textContent, '');
   app.context.Camera_fermer_flux(4);
   assert.equal(app.video.cameraStopped, true);
   assert.equal(app.video.attrs.src, undefined);
   assert.equal(app.fetches[0].request.signal.aborted, true);
 });

test('cancels a pending retry when the camera frame is stopped', async () =>
 { class MediaSource { static isTypeSupported () { return true; } }
   const app = setup({ MediaSource, fetch: () => Promise.reject(new Error('offline')) });
   app.context.Camera_attacher_mp4(app.video, 'https://camera/stream.mp4', 4);
   await flush();
   await flush();
   assert.equal(app.fetches.length, 1);
   assert.equal(app.timers.size, 1);
   app.context.Camera_fermer_flux(4);
   assert.equal(app.timers.size, 0);
   assert.equal(app.video.cameraStopped, true);
 });

test('does not reconnect an old frame after it has been replaced', async () =>
 { class MediaSource { static isTypeSupported () { return true; } }
   const app = setup({ MediaSource, fetch: () => Promise.reject(new Error('offline')) });
   app.context.Camera_attacher_mp4(app.video, 'https://camera/stream.mp4', 4);
   await flush();
   await flush();
   const retry = Array.from(app.timers.values())[0];
   const replacement = { id: app.video.id };
   app.context.document.getElementById = id => id === app.video.id ? replacement : null;
   retry.callback();
   await flush();
   assert.equal(app.fetches.length, 1);
 });

test('stops camera streams when the page moves to the background', () =>
 { const listeners = {};
   const calls = { stop: 0, load: 0 };
   const document = { hidden: false, addEventListener (name, callback) { listeners[name] = callback; } };
   const context = {
     window: { location: { pathname: '/room' } }, document, navigator: { userAgent: 'Desktop' },
     Synoptique: { page: 'room' },
     Load_mqtt () {},
     Arreter_toutes_cameras () { calls.stop++; },
     Charger_un_synoptique () { calls.load++; }
   };
   vm.runInNewContext(homeSource, context);
   context.Charger_un_synoptique = () => { calls.load++; };
   context.Load_page();
   document.hidden = true;
   listeners.visibilitychange();
   assert.equal(calls.stop, 1);
   assert.equal(calls.load, 1);
   document.hidden = false;
   listeners.visibilitychange();
   assert.equal(calls.stop, 1);
   assert.equal(calls.load, 2);
 });

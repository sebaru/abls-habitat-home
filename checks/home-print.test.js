const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../public/js/home.js'), 'utf8');

function image (href, xlinkHref)
 { return {
     listeners: {},
     getAttribute: name => name === 'href' ? href : null,
     getAttributeNS: (namespace, name) => namespace === 'http://www.w3.org/1999/xlink' && name === 'href' ? xlinkHref : null,
     addEventListener (name, callback) { this.listeners[name] = callback; },
     emit (name) { this.listeners[name](); }
   };
 }

function setup (images = [], options = {})
 { const errors = [];
   const trame = {};
   const copie = { querySelectorAll: () => images };
   const doc = {
     documentElement: {},
     head: { appendChild (style) { doc.style = style; } },
     body: { appendChild (node) { doc.child = node; } },
     createElement: () => ({}),
     importNode (node, deep) { assert.equal(node, trame); assert.equal(deep, true); return copie; }
   };
   const popup = {
     document: doc, closed: false, prints: 0,
     focus () {},
     print () { assert.equal(typeof this.onafterprint, 'function'); this.prints++; },
     close () { this.closed = true; }
   };
   const context = {
     document: { getElementById: () => options.missing ? null : trame },
     window: { open: () => options.blocked ? null : popup },
     Synoptique: { page: 'TEST', libelle: 'Vue <test> & détail' },
     Show_shell_error: message => errors.push(message)
   };
   vm.runInNewContext(source, context);
   return { context, doc, popup, copie, errors };
 }

const flush = () => new Promise(resolve => setImmediate(resolve));

test('waits for all SVG images before printing the cloned synoptic', async () =>
 { const first = image('first.svg');
   const second = image(null, 'second.svg');
   const app = setup([first, second, image(null, null)]);
   app.context.Imprimer_synoptique();
   assert.equal(app.doc.title, 'TEST - Vue <test> & détail');
   assert.match(app.doc.style.textContent, /@page\s*\{\s*size:\s*A4 landscape/);
   assert.equal(app.doc.child, app.copie);
   first.emit('load');
   await flush();
   assert.equal(app.popup.prints, 0);
   second.emit('load');
   await flush();
   assert.equal(app.popup.prints, 1);
   app.popup.onafterprint();
   assert.equal(app.popup.closed, true);
   assert.deepEqual(app.errors, []);
 });

test('reports an image loading failure instead of printing an incomplete synoptic', async () =>
 { const broken = image('broken.svg');
   const app = setup([broken]);
   app.context.Imprimer_synoptique();
   broken.emit('error');
   await flush();
   assert.equal(app.popup.prints, 0);
   assert.equal(app.popup.closed, true);
   assert.match(app.errors[0], /image.*chargée/);
 });

test('prints without images and reports a blocked popup', async () =>
 { const app = setup();
   app.context.Imprimer_synoptique();
   await flush();
   assert.equal(app.popup.prints, 1);
   const blocked = setup([], { blocked: true });
   blocked.context.Imprimer_synoptique();
   assert.match(blocked.errors[0], /pop-ups/);
 });

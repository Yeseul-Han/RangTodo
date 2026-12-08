const [x0, y0, x1, y1, mod] = process.argv.slice(2).map(Number);
const list = await (await fetch("http://127.0.0.1:9223/json")).json();
const ws = new WebSocket(list.find((t) => t.type === "page").webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener("open", r));
let id = 0;
const call = (method, params) => new Promise((res) => { const my = ++id; const h = (m) => { const d = JSON.parse(m.data); if (d.id === my) { ws.removeEventListener("message", h); res(d); } }; ws.addEventListener("message", h); ws.send(JSON.stringify({ id: my, method, params })); });
const ev = (type, x, y, extra = {}) => call("Input.dispatchMouseEvent", { type, x, y, modifiers: mod, button: "left", buttons: type === "mouseReleased" ? 0 : (type === "mousePressed" || extra.down ? 1 : 0), clickCount: 1, ...extra });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
await ev("mouseMoved", x0, y0, { button: "none" }); await sleep(150);
await ev("mousePressed", x0, y0); 
for (let i = 1; i <= 6; i++) { await ev("mouseMoved", x0 + ((x1 - x0) * i) / 6, y0 + ((y1 - y0) * i) / 6, { down: true }); await sleep(30); }
await ev("mouseReleased", x1, y1);
await sleep(100);
await ev("mouseMoved", x1 + 1, y1, { button: "none", modifiers: 0 });
ws.close(); process.exit(0);

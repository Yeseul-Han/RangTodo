const [x, y] = process.argv.slice(2).map(Number);
const list = await (await fetch("http://127.0.0.1:9223/json")).json();
const ws = new WebSocket(list.find((t) => t.type === "page").webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener("open", r));
let id = 0;
const call = (method, params) => new Promise((res) => { const my = ++id; const h = (m) => { const d = JSON.parse(m.data); if (d.id === my) { ws.removeEventListener("message", h); res(d); } }; ws.addEventListener("message", h); ws.send(JSON.stringify({ id: my, method, params })); });
await call("Input.dispatchMouseEvent", { type: "mouseMoved", x, y, button: "none" });
const out = [];
for (let i = 0; i < 12; i++) {
  await new Promise((r) => setTimeout(r, 120));
  const d = await call("Runtime.evaluate", { expression: "(()=>{const b=document.querySelector('.routine-list .chip');const r=b.getBoundingClientRect();return [Math.round(r.left),Math.round(r.top),b.matches(':hover')].join(',')})()", returnByValue: true });
  out.push(d.result.result.value);
}
console.log(out.join(" | "));
ws.close(); process.exit(0);

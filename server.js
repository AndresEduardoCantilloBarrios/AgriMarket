// AgriMarket · MVP funcional (Actividad 3). Node 22.13+ · Express · SQLite (node:sqlite)
const express = require("express");
const { DatabaseSync } = require("node:sqlite");
const crypto = require("node:crypto");
const path = require("node:path");

const db = new DatabaseSync(process.env.DB_PATH || path.join(__dirname, "agrimarket.db"));
db.exec(`
CREATE TABLE IF NOT EXISTS usuarios(id INTEGER PRIMARY KEY, nombre TEXT NOT NULL, correo TEXT UNIQUE NOT NULL,
  hash TEXT NOT NULL, salt TEXT NOT NULL, rol TEXT NOT NULL CHECK(rol IN('productor','consumidor')), telefono TEXT, vereda TEXT);
CREATE TABLE IF NOT EXISTS productos(id INTEGER PRIMARY KEY, productor_id INTEGER NOT NULL REFERENCES usuarios(id),
  nombre TEXT NOT NULL, categoria TEXT NOT NULL, precio INTEGER NOT NULL, unidad TEXT NOT NULL DEFAULT 'kg',
  cantidad INTEGER NOT NULL, descripcion TEXT, activo INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS solicitudes(id INTEGER PRIMARY KEY, producto_id INTEGER NOT NULL REFERENCES productos(id),
  consumidor_id INTEGER NOT NULL REFERENCES usuarios(id), cantidad INTEGER NOT NULL, contacto TEXT NOT NULL, mensaje TEXT,
  estado TEXT NOT NULL DEFAULT 'pendiente' CHECK(estado IN('pendiente','aceptada','rechazada','cancelada')),
  creada TEXT NOT NULL DEFAULT (datetime('now','localtime')));`);

const CATS = ["Frutas", "Verduras", "Tubérculos", "Lácteos"];
const CLS = { Frutas: "f", Verduras: "v", Tubérculos: "t", Lácteos: "l" };
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const money = (n) => "$" + Number(n).toLocaleString("es-CO");
const hash = (pw, salt) => crypto.scryptSync(pw, salt, 32).toString("hex");
const one = (sql, ...a) => db.prepare(sql).get(...a);
const all = (sql, ...a) => db.prepare(sql).all(...a);
const run = (sql, ...a) => db.prepare(sql).run(...a);

function crearUsuario({ nombre, correo, password, rol, telefono = "", vereda = "" }) {
  const salt = crypto.randomBytes(16).toString("hex");
  return run("INSERT INTO usuarios(nombre,correo,hash,salt,rol,telefono,vereda) VALUES(?,?,?,?,?,?,?)",
    nombre, correo.toLowerCase(), hash(password, salt), salt, rol, telefono, vereda).lastInsertRowid;
}
if (!one("SELECT id FROM usuarios LIMIT 1")) { // datos de demostración (ficticios)
  const p = crearUsuario({ nombre: "Finca La Esperanza", correo: "productor@demo.co", password: "demo1234", rol: "productor", vereda: "Vereda El Roble" });
  crearUsuario({ nombre: "Camila Torres", correo: "consumidor@demo.co", password: "demo1234", rol: "consumidor", telefono: "3100000000" });
  [["Tomate chonto", "Verduras", 3500, 40], ["Mora de Castilla", "Frutas", 9000, 25], ["Papa pastusa", "Tubérculos", 2200, 120], ["Zanahoria", "Verduras", 1800, 60]]
    .forEach(([n, c, pr, q]) => run("INSERT INTO productos(productor_id,nombre,categoria,precio,cantidad,descripcion) VALUES(?,?,?,?,?,?)", p, n, c, pr, q, "Cosechado esta semana."));
}

// ---------- sesiones ----------
const sesiones = new Map();
const cookie = (req, k) => (req.headers.cookie || "").split(";").map((c) => c.trim().split("=")).find(([n]) => n === k)?.[1];
const app = express();
app.use(express.urlencoded({ extended: false }));
app.use(express.static(path.join(__dirname, "public")));
app.use((req, res, next) => { const id = sesiones.get(cookie(req, "sid")); req.user = id ? one("SELECT * FROM usuarios WHERE id=?", id) : null; next(); });
const need = (rol) => (req, res, next) => !req.user ? res.redirect("/login?err=" + encodeURIComponent("Inicia sesión para continuar.")) :
  rol && req.user.rol !== rol ? res.status(403).send(page(req, "Acceso denegado", `<div class="main"><div class="bad">No tienes permiso para esta sección.</div><a class="btn" href="/">Volver</a></div>`)) : next();
const back = (res, to, ok, err) => res.redirect(to + (to.includes("?") ? "&" : "?") + (err ? "err=" + encodeURIComponent(err) : "ok=" + encodeURIComponent(ok)));

// ---------- plantilla ----------
function page(req, titulo, cuerpo, { tab = "", atras = "" } = {}) {
  const u = req.user, prod = u?.rol === "productor";
  const tabs = prod ? [["/panel", "Inicio"], ["/producto-nuevo", "Productos"], ["/solicitudes", "Solicitudes"]]
    : [["/", "Catálogo"], ["/solicitudes", "Mis solicitudes"], [u ? "/salir" : "/login", u ? "Salir" : "Ingresar"]];
  const msg = (req.query.ok ? `<div class="ok" role="status">${esc(req.query.ok)}</div>` : "") + (req.query.err ? `<div class="bad" role="alert">${esc(req.query.err)}</div>` : "");
  return `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(titulo)} · AgriMarket</title>
<link href="https://fonts.googleapis.com/css2?family=Nunito+Sans:wght@400;600;700;800&family=Sora:wght@600;800&display=swap" rel="stylesheet"><link rel="stylesheet" href="/styles.css"></head>
<body><div class="app"><section class="screen on auto"><div class="top">${atras ? `<a href="${atras}" aria-label="Volver">←</a>` : ""}<h2>${esc(titulo)}</h2>${u ? `<a href="/salir">Salir</a>` : `<a href="/login">Ingresar</a>`}</div>
<div class="main">${msg}${cuerpo}</div><nav class="tabs">${tabs.map(([h, t]) => `<a href="${h}"${t === tab ? ' class="on"' : ""}>${t}</a>`).join("")}</nav></section></div></body></html>`;
}
const campo = (id, label, o = {}) => `<div class="field"><label for="${id}">${label}</label><input id="${id}" name="${id}" ${o.type ? `type="${o.type}"` : ""} ${o.req === false ? "" : "required"} ${o.extra || ""} value="${esc(o.v || "")}">${o.hint ? `<small>${o.hint}</small>` : ""}</div>`;
const tarjeta = (p) => `<a class="card" href="/producto/${p.id}"><div class="ph ${CLS[p.categoria]}">${esc(p.categoria)}</div><div class="b"><strong>${esc(p.nombre)}</strong><div class="price">${money(p.precio)} / ${esc(p.unidad)}</div><div class="meta">${esc(p.vereda || "")}</div></div></a>`;
const badge = (e) => `<span class="badge ${{ pendiente: "b-pend", aceptada: "b-ok", rechazada: "b-no", cancelada: "b-no" }[e]}">${e[0].toUpperCase() + e.slice(1)}</span>`;

// ---------- acceso ----------
app.get("/login", (req, res) => res.send(page(req, "Ingresar", `<form method="post" action="/login">${campo("correo", "Correo electrónico", { type: "email" })}${campo("password", "Contraseña", { type: "password" })}<button class="btn" type="submit">Ingresar</button></form><a class="btn ghost" href="/registro">Crear cuenta</a><a class="link" href="/">Ver el catálogo sin registrarme</a><p class="meta">Demo: productor@demo.co / consumidor@demo.co · clave demo1234</p>`, { tab: "Ingresar" })));
app.post("/login", (req, res) => {
  const u = one("SELECT * FROM usuarios WHERE correo=?", String(req.body.correo || "").toLowerCase());
  if (!u || hash(String(req.body.password || ""), u.salt) !== u.hash) return back(res, "/login", "", "Correo o contraseña incorrectos.");
  const sid = crypto.randomBytes(24).toString("hex"); sesiones.set(sid, u.id);
  res.setHeader("Set-Cookie", `sid=${sid}; HttpOnly; SameSite=Lax; Path=/`); res.redirect(u.rol === "productor" ? "/panel" : "/");
});
app.get("/salir", (req, res) => { sesiones.delete(cookie(req, "sid")); res.setHeader("Set-Cookie", "sid=; Max-Age=0; Path=/"); res.redirect("/"); });
app.get("/registro", (req, res) => res.send(page(req, "Crear cuenta", `<form method="post" action="/registro"><div class="field"><label for="rol">Soy</label><select id="rol" name="rol"><option value="productor">Productor</option><option value="consumidor">Consumidor</option></select></div>
${campo("nombre", "Nombre completo")}${campo("correo", "Correo electrónico", { type: "email" })}${campo("telefono", "Teléfono (opcional)", { type: "tel", req: false })}${campo("vereda", "Vereda o municipio (productores)", { req: false })}${campo("password", "Contraseña", { type: "password", extra: 'minlength="8"', hint: "Mínimo 8 caracteres." })}
<p class="meta"><input type="checkbox" id="acepto" name="acepto" required> <label for="acepto">Acepto la política de tratamiento de datos.</label></p><button class="btn" type="submit">Crear cuenta</button></form>`, { atras: "/login" })));
app.post("/registro", (req, res) => {
  const b = req.body;
  if (!b.nombre?.trim() || !b.correo?.trim() || !b.password) return back(res, "/registro", "", "Datos incompletos.");
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(b.correo)) return back(res, "/registro", "", "El formato del correo no es válido.");
  if (b.password.length < 8) return back(res, "/registro", "", "La contraseña debe tener mínimo 8 caracteres.");
  if (!["productor", "consumidor"].includes(b.rol)) return back(res, "/registro", "", "Elige un rol válido.");
  if (one("SELECT id FROM usuarios WHERE correo=?", b.correo.toLowerCase())) return back(res, "/registro", "", "Usuario ya registrado.");
  crearUsuario({ nombre: b.nombre.trim(), correo: b.correo.trim(), password: b.password, rol: b.rol, telefono: b.telefono, vereda: b.vereda });
  back(res, "/login", "Cuenta creada. Ya puedes iniciar sesión.");
});

// ---------- catálogo (público) ----------
app.get("/", (req, res) => {
  const cat = CATS.includes(req.query.cat) ? req.query.cat : "", q = String(req.query.q || "").trim();
  const ps = all(`SELECT p.*, u.vereda FROM productos p JOIN usuarios u ON u.id=p.productor_id WHERE p.activo=1 AND p.cantidad>0
    AND (?='' OR p.categoria=?) AND (?='' OR p.nombre LIKE '%'||?||'%') ORDER BY p.id DESC`, cat, cat, q, q);
  const chips = ["", ...CATS].map((c) => `<a class="chip${c === cat ? " on" : ""}" href="/?cat=${encodeURIComponent(c)}&q=${encodeURIComponent(q)}">${c || "Todos"}</a>`).join("");
  res.send(page(req, "Catálogo", `<form method="get" action="/"><input type="hidden" name="cat" value="${esc(cat)}"><div class="field"><label for="q" class="meta">Buscar productos</label><input id="q" name="q" type="search" placeholder="Tomate, papa, mora…" value="${esc(q)}"></div></form>
<div class="chips">${chips}</div>${ps.length ? `<div class="grid">${ps.map(tarjeta).join("")}</div>` : `<div class="alert">No hay productos para esta búsqueda. Prueba con otra categoría.</div>`}`, { tab: "Catálogo" }));
});
app.get("/producto/:id", (req, res) => {
  const p = one("SELECT p.*, u.nombre AS productor, u.vereda FROM productos p JOIN usuarios u ON u.id=p.productor_id WHERE p.id=?", req.params.id);
  if (!p || !p.activo) return res.status(404).send(page(req, "No encontrado", `<div class="alert">Este producto no está disponible.</div><a class="btn" href="/">Volver al catálogo</a>`, { atras: "/" }));
  res.send(page(req, "Detalle del producto", `<div class="ph ${CLS[p.categoria]} big" style="margin:-16px -16px 16px">${esc(p.categoria)}</div><h1 style="font-size:1.5rem">${esc(p.nombre)}</h1><p class="price" style="font-size:1.25rem">${money(p.precio)} / ${esc(p.unidad)}</p><p class="meta">Disponible: ${p.cantidad} ${esc(p.unidad)}</p>
<div class="item"><strong>${esc(p.productor)}</strong><div class="meta">${esc(p.vereda || "Origen local")}</div></div><p style="margin-top:12px">${esc(p.descripcion)}</p><a class="btn alt" href="/solicitar/${p.id}">Solicitar compra</a>`, { atras: "/" }));
});

// ---------- solicitud de compra (funcionalidad principal) ----------
app.get("/solicitar/:id", need("consumidor"), (req, res) => {
  const p = one("SELECT * FROM productos WHERE id=? AND activo=1", req.params.id);
  if (!p) return res.redirect("/");
  res.send(page(req, "Solicitud de compra", `<div class="alert">El productor recibirá tu solicitud y te contactará. El pago y la entrega se acuerdan directamente con él.</div><p><strong>${esc(p.nombre)}</strong> · ${money(p.precio)} / ${esc(p.unidad)}</p>
<form method="post" action="/solicitar/${p.id}">${campo("cantidad", "Cantidad (" + esc(p.unidad) + ")", { type: "number", extra: `min="1" max="${p.cantidad}"`, v: 1, hint: "Máximo disponible: " + p.cantidad + " " + esc(p.unidad) + "." })}
${campo("contacto", "Teléfono o correo de contacto", { v: req.user.telefono || req.user.correo })}<div class="field"><label for="mensaje">Mensaje (opcional)</label><textarea id="mensaje" name="mensaje" rows="3"></textarea></div><button class="btn" type="submit">Enviar solicitud</button></form><a class="btn ghost" href="/producto/${p.id}">Cancelar</a>`, { atras: "/producto/" + p.id }));
});
app.post("/solicitar/:id", need("consumidor"), (req, res) => {
  const p = one("SELECT * FROM productos WHERE id=? AND activo=1", req.params.id), n = parseInt(req.body.cantidad, 10);
  if (!p) return res.redirect("/");
  const to = "/solicitar/" + p.id;
  if (!Number.isInteger(n) || n < 1) return back(res, to, "", "Indica una cantidad válida.");
  if (n > p.cantidad) return back(res, to, "", `La cantidad supera lo disponible (${p.cantidad} ${p.unidad}).`); // RN-03
  if (!req.body.contacto?.trim()) return back(res, to, "", "Indica un teléfono o correo de contacto.");
  run("INSERT INTO solicitudes(producto_id,consumidor_id,cantidad,contacto,mensaje) VALUES(?,?,?,?,?)", p.id, req.user.id, n, req.body.contacto.trim(), (req.body.mensaje || "").trim());
  back(res, "/solicitudes", "Solicitud enviada. El productor te contactará.");
});

app.get("/solicitudes", need(), (req, res) => {
  const prod = req.user.rol === "productor", f = prod ? "p.productor_id=?" : "s.consumidor_id=?";
  const rows = all(`SELECT s.*, p.nombre AS producto, p.unidad, u.nombre AS consumidor FROM solicitudes s JOIN productos p ON p.id=s.producto_id JOIN usuarios u ON u.id=s.consumidor_id WHERE ${f} ORDER BY s.id DESC`, req.user.id);
  const form = (s, accion, texto, cls) => `<form class="inline" method="post" action="/solicitudes/${s.id}/${accion}"><button class="btn sm ${cls}" type="submit">${texto}</button></form>`;
  const item = (s) => `<div class="item"><div class="row"><strong>${s.cantidad} ${esc(s.unidad)} · ${esc(s.producto)}</strong>${badge(s.estado)}</div><div class="meta">${prod ? esc(s.consumidor) + " · " : ""}${esc(s.contacto)} · ${esc(s.creada)}</div>${s.mensaje ? `<p style="margin:8px 0 0">«${esc(s.mensaje)}»</p>` : ""}
    ${s.estado === "pendiente" ? `<div class="row" style="margin-top:10px">${prod ? form(s, "aceptar", "Aceptar", "") + form(s, "rechazar", "Rechazar", "ghost") : form(s, "cancelar", "Cancelar solicitud", "ghost")}</div>` : ""}</div>`;
  const cnt = (e) => rows.filter((r) => r.estado === e).length;
  res.send(page(req, prod ? "Solicitudes recibidas" : "Mis solicitudes", `${prod ? `<div class="stat"><div><b>${rows.length}</b>Recibidas</div><div><b>${cnt("aceptada")}</b>Aceptadas</div><div><b>${cnt("rechazada")}</b>Rechazadas</div></div>` : ""}${rows.length ? `<div class="list">${rows.map(item).join("")}</div>` : `<div class="alert">Aún no tienes solicitudes.</div>`}`, { tab: prod ? "Solicitudes" : "Mis solicitudes" }));
});
app.post("/solicitudes/:id/:accion", need(), (req, res) => {
  const s = one("SELECT s.*, p.productor_id, p.cantidad AS stock FROM solicitudes s JOIN productos p ON p.id=s.producto_id WHERE s.id=?", req.params.id), a = req.params.accion;
  const prod = req.user.rol === "productor";
  if (!s || s.estado !== "pendiente" || (prod ? s.productor_id !== req.user.id : s.consumidor_id !== req.user.id)) return back(res, "/solicitudes", "", "No se puede modificar esta solicitud.");
  if (prod && a === "aceptar") { // RN-03: al aceptar se descuenta el inventario
    if (s.cantidad > s.stock) return back(res, "/solicitudes", "", "No hay inventario suficiente para aceptar.");
    run("UPDATE productos SET cantidad=cantidad-? WHERE id=?", s.cantidad, s.producto_id); run("UPDATE solicitudes SET estado='aceptada' WHERE id=?", s.id);
  } else if (prod && a === "rechazar") run("UPDATE solicitudes SET estado='rechazada' WHERE id=?", s.id);
  else if (!prod && a === "cancelar") run("UPDATE solicitudes SET estado='cancelada' WHERE id=?", s.id);
  else return back(res, "/solicitudes", "", "Acción no permitida.");
  back(res, "/solicitudes", "Solicitud actualizada.");
});

// ---------- panel del productor ----------
app.get("/panel", need("productor"), (req, res) => {
  const ps = all("SELECT * FROM productos WHERE productor_id=? ORDER BY id DESC", req.user.id);
  const pend = one("SELECT COUNT(*) n FROM solicitudes s JOIN productos p ON p.id=s.producto_id WHERE p.productor_id=? AND s.estado='pendiente'", req.user.id).n;
  const ate = one("SELECT COUNT(*) n FROM solicitudes s JOIN productos p ON p.id=s.producto_id WHERE p.productor_id=? AND s.estado='aceptada'", req.user.id).n;
  res.send(page(req, "Hola, " + req.user.nombre, `<div class="stat"><div><b>${ps.length}</b>Productos</div><div><b>${pend}</b>Pendientes</div><div><b>${ate}</b>Atendidas</div></div><a class="btn alt" href="/producto-nuevo">+ Agregar producto</a><h3 style="margin-top:18px">Mis productos</h3>
<div class="list">${ps.map((p) => `<div class="item"><div class="row"><div><strong>${esc(p.nombre)}</strong><div class="meta">${p.cantidad} ${esc(p.unidad)} · ${money(p.precio)}</div></div><span class="badge ${p.activo ? "b-ok" : "b-no"}">${p.activo ? "Publicado" : "Oculto"}</span></div>
<form method="post" action="/productos/${p.id}/visibilidad" style="margin-top:8px"><button class="btn sm ghost" type="submit">${p.activo ? "Ocultar" : "Publicar de nuevo"}</button></form></div>`).join("") || '<div class="alert">Aún no has publicado productos.</div>'}</div>`, { tab: "Inicio" }));
});
app.get("/producto-nuevo", need("productor"), (req, res) => res.send(page(req, "Nuevo producto", `<form method="post" action="/productos">${campo("nombre", "Nombre del producto")}
<div class="field"><label for="categoria">Categoría</label><select id="categoria" name="categoria">${CATS.map((c) => `<option>${c}</option>`).join("")}</select></div>
<div class="grid">${campo("precio", "Precio (COP)", { type: "number", extra: 'min="1"' })}<div class="field"><label for="unidad">Unidad</label><select id="unidad" name="unidad"><option>kg</option><option>unidad</option><option>litro</option></select></div></div>
${campo("cantidad", "Cantidad disponible", { type: "number", extra: 'min="1"' })}<div class="field"><label for="descripcion">Descripción</label><textarea id="descripcion" name="descripcion" rows="2"></textarea></div><button class="btn" type="submit">Publicar</button></form><a class="btn ghost" href="/panel">Cancelar</a>`, { tab: "Productos", atras: "/panel" })));
app.post("/productos", need("productor"), (req, res) => {
  const b = req.body, precio = parseInt(b.precio, 10), cant = parseInt(b.cantidad, 10);
  if (!b.nombre?.trim() || !CATS.includes(b.categoria) || !(precio > 0) || !(cant > 0)) return back(res, "/producto-nuevo", "", "Revisa los campos: nombre, categoría, precio y cantidad son obligatorios.");
  run("INSERT INTO productos(productor_id,nombre,categoria,precio,unidad,cantidad,descripcion) VALUES(?,?,?,?,?,?,?)", req.user.id, b.nombre.trim(), b.categoria, precio, ["kg", "unidad", "litro"].includes(b.unidad) ? b.unidad : "kg", cant, (b.descripcion || "").trim());
  back(res, "/panel", "Producto publicado en el catálogo.");
});
app.post("/productos/:id/visibilidad", need("productor"), (req, res) => {
  run("UPDATE productos SET activo=1-activo WHERE id=? AND productor_id=?", req.params.id, req.user.id); back(res, "/panel", "Producto actualizado.");
});

const PORT = process.env.PORT || 3000;
if (require.main === module) app.listen(PORT, () => console.log(`AgriMarket en http://localhost:${PORT}`));
module.exports = app;

"use strict";
// Lanzador Retro (web): biblioteca local en IndexedDB y EmulatorJS para jugar. Los juegos no salen del navegador.

const EMULADOR = "https://cdn.emulatorjs.org/4.2.3/data/";

const CONSOLAS = {
  nes: "NES", snes: "Super Nintendo", gb: "Game Boy / Color", gba: "Game Boy Advance", nds: "Nintendo DS",
  n64: "Nintendo 64", segaMD: "Mega Drive", segaMS: "Master System", segaGG: "Game Gear", segaCD: "Mega CD",
  sega32x: "32X", psx: "PlayStation", pce: "PC Engine", atari2600: "Atari 2600", atari7800: "Atari 7800",
  lynx: "Atari Lynx", ngp: "Neo Geo Pocket", ws: "WonderSwan", vb: "Virtual Boy", coleco: "ColecoVision", arcade: "Arcade",
};

// Extensiones que solo usa una consola. Las demás (zip, bin, iso…) se preguntan.
const POR_EXTENSION = {
  nes: "nes", fds: "nes", unf: "nes", unif: "nes",
  sfc: "snes", smc: "snes", fig: "snes", swc: "snes",
  gb: "gb", gbc: "gb", gba: "gba", nds: "nds",
  n64: "n64", z64: "n64", v64: "n64",
  md: "segaMD", gen: "segaMD", smd: "segaMD", sms: "segaMS", gg: "segaGG", "32x": "sega32x",
  chd: "psx", pbp: "psx", pce: "pce", a26: "atari2600", a78: "atari7800", lnx: "lynx",
  ngp: "ngp", ngc: "ngp", ws: "ws", wsc: "ws", vb: "vb", vboy: "vb", col: "coleco",
};
const PREGUNTAR = { zip: "arcade", "7z": "arcade", bin: "psx", iso: "psx", img: "psx", cue: "psx" };

const $ = (id) => document.getElementById(id);
const estado = (texto) => { $("estado").textContent = texto; };

// ---------- Base de datos ----------
function abrirBase() {
  return new Promise((ok, ko) => {
    const peticion = indexedDB.open("lanzador-retro", 1);
    peticion.onupgradeneeded = () => peticion.result.createObjectStore("juegos", { keyPath: "id" });
    peticion.onsuccess = () => ok(peticion.result);
    peticion.onerror = () => ko(peticion.error);
  });
}

async function operar(modo, accion) {
  const base = await abrirBase();
  try {
    return await new Promise((ok, ko) => {
      const tx = base.transaction("juegos", modo);
      const peticion = accion(tx.objectStore("juegos"));
      tx.oncomplete = () => ok(peticion && peticion.result);
      tx.onerror = () => ko(tx.error);
      tx.onabort = () => ko(tx.error || new Error("Operación cancelada"));
    });
  } finally {
    base.close();
  }
}

const todos = () => operar("readonly", (s) => s.getAll());
const uno = (id) => operar("readonly", (s) => s.get(id));
const guardar = (juego) => operar("readwrite", (s) => s.put(juego));
const borrar = (id) => operar("readwrite", (s) => s.delete(id));

// ---------- Añadir juegos ----------
function extension(nombre) {
  const punto = nombre.lastIndexOf(".");
  return punto < 0 ? "" : nombre.slice(punto + 1).toLowerCase();
}

function sinExtension(nombre) {
  const punto = nombre.lastIndexOf(".");
  return punto <= 0 ? nombre : nombre.slice(0, punto);
}

function preguntarConsola(nombre, propuesta) {
  const dialogo = $("preguntar");
  $("preguntaTexto").textContent = `¿De qué consola es «${nombre}»?`;
  const select = $("preguntaConsola");
  select.replaceChildren(...Object.entries(CONSOLAS).map(([clave, texto]) => new Option(texto, clave)));
  select.value = propuesta;
  return new Promise((ok) => {
    dialogo.addEventListener("close", () => ok(dialogo.returnValue === "ok" ? select.value : null), { once: true });
    dialogo.returnValue = "";
    dialogo.showModal();
  });
}

async function anadir(archivos) {
  let anadidos = 0;
  const ignorados = [];
  for (const archivo of archivos) {
    const ext = extension(archivo.name);
    let sistema = POR_EXTENSION[ext];
    if (!sistema && ext in PREGUNTAR) sistema = await preguntarConsola(archivo.name, PREGUNTAR[ext]);
    if (!sistema) {
      ignorados.push(archivo.name);
      continue;
    }
    try {
      await guardar({ id: crypto.randomUUID(), nombre: sinExtension(archivo.name), archivo: archivo.name,
                      sistema, datos: archivo, fecha: Date.now() });
      anadidos++;
    } catch (error) {
      ignorados.push(`${archivo.name} (${error.name === "QuotaExceededError" ? "no queda espacio en el navegador" : error.message})`);
    }
  }
  if (anadidos && navigator.storage && navigator.storage.persist) navigator.storage.persist();
  estado(`${anadidos} juego(s) añadido(s).` + (ignorados.length ? ` No añadidos: ${ignorados.join(", ")}.` : ""));
  await pintar();
}

// ---------- Biblioteca ----------
let juegos = [];

async function pintar() {
  juegos = (await todos()).sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
  const filtro = $("consola");
  const elegida = filtro.value;
  const presentes = [...new Set(juegos.map((j) => j.sistema))].sort((a, b) => CONSOLAS[a].localeCompare(CONSOLAS[b], "es"));
  filtro.replaceChildren(new Option("Todas las consolas", ""), ...presentes.map((s) => new Option(CONSOLAS[s], s)));
  filtro.value = presentes.includes(elegida) ? elegida : "";

  const texto = $("buscar").value.trim().toLowerCase();
  const visibles = juegos.filter((j) => (!filtro.value || j.sistema === filtro.value) && j.nombre.toLowerCase().includes(texto));
  $("vacio").hidden = juegos.length > 0;
  $("lista").replaceChildren(...visibles.map(tarjeta));
  const sinCoincidencias = "Ningún juego coincide con la búsqueda.";
  if (juegos.length && !visibles.length) estado(sinCoincidencias);
  else if ($("estado").textContent === sinCoincidencias) estado("");
}

function tarjeta(juego) {
  const li = document.createElement("li");
  li.className = "tarjeta";
  const nombre = document.createElement("span");
  nombre.className = "nombre";
  nombre.textContent = juego.nombre;
  const sistema = document.createElement("span");
  sistema.className = "sistema";
  sistema.textContent = `${CONSOLAS[juego.sistema]} · ${(juego.datos.size / 1048576).toFixed(1)} MB`;
  const fila = document.createElement("div");
  fila.className = "fila";
  const jugar = document.createElement("button");
  jugar.type = "button";
  jugar.className = "jugar";
  jugar.textContent = "Jugar";
  jugar.setAttribute("aria-label", `Jugar a ${juego.nombre}`);
  jugar.onclick = () => { location.search = "?jugar=" + encodeURIComponent(juego.id); };
  const quitar = document.createElement("button");
  quitar.type = "button";
  quitar.textContent = "Quitar";
  quitar.setAttribute("aria-label", `Quitar ${juego.nombre} de la biblioteca`);
  quitar.onclick = async () => {
    if (!confirm(`¿Quitar «${juego.nombre}» de la biblioteca? El archivo de tu PC no se toca.`)) return;
    await borrar(juego.id);
    estado(`«${juego.nombre}» quitado.`);
    await pintar();
  };
  fila.append(jugar, quitar);
  li.append(nombre, sistema, fila);
  return li;
}

// ---------- Jugar ----------
async function jugar(id) {
  const juego = await uno(id);
  if (!juego) {
    history.replaceState(null, "", location.pathname);
    estado("Ese juego ya no está en la biblioteca.");
    return pintar();
  }
  $("biblioteca").hidden = true;
  document.querySelector(".cabecera").hidden = true;
  $("juego").hidden = false;
  $("titulo").textContent = `${juego.nombre} · ${CONSOLAS[juego.sistema]}`;
  document.title = `${juego.nombre} · Lanzador Retro`;

  Object.assign(window, {
    EJS_player: "#emulador",
    EJS_core: juego.sistema,
    EJS_gameName: juego.nombre,
    EJS_gameUrl: new File([juego.datos], juego.archivo),
    EJS_pathtodata: EMULADOR,
    EJS_language: "es-ES",
    EJS_startOnLoaded: true,
    EJS_color: "#e0475b",
    EJS_defaultOptions: localStorage.getItem("crt") === "1" ? { shader: "crt-geom.glslp" } : {},
  });
  const script = document.createElement("script");
  script.src = EMULADOR + "loader.js";
  script.onerror = () => { $("titulo").textContent = "No se pudo cargar el emulador: revisa la conexión a internet."; };
  document.body.append(script);
}

function volver() {
  // Guarda la partida de la memoria del juego antes de salir (las partidas rápidas ya se guardan al hacerlas).
  try { window.EJS_emulator?.gameManager?.saveSaveFiles?.(); } catch { /* el emulador aún no había arrancado */ }
  setTimeout(() => { location.href = location.pathname; }, 300);
}

// ---------- Arranque ----------
$("elegir").addEventListener("change", (e) => { anadir([...e.target.files]); e.target.value = ""; });
$("buscar").addEventListener("input", pintar);
$("consola").addEventListener("change", pintar);
$("volver").addEventListener("click", volver);
$("crt").checked = localStorage.getItem("crt") === "1";
$("crt").addEventListener("change", (e) => localStorage.setItem("crt", e.target.checked ? "1" : "0"));

const zona = $("biblioteca");
zona.addEventListener("dragover", (e) => { e.preventDefault(); zona.classList.add("arrastrando"); });
zona.addEventListener("dragleave", () => zona.classList.remove("arrastrando"));
zona.addEventListener("drop", (e) => { e.preventDefault(); zona.classList.remove("arrastrando"); anadir([...e.dataTransfer.files]); });

const pedido = new URLSearchParams(location.search).get("jugar");
(pedido ? jugar(pedido) : pintar()).catch((error) => estado("Error: " + error.message));

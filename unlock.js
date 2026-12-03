"use strict";

const passwordForm = document.getElementById("password-form");
const passwordInput = document.getElementById("album-password");
const unlockStatus = document.getElementById("unlock-status");
const passwordButton = passwordForm.querySelector("button");
const textEncoder = new TextEncoder();

async function albumKey(password) {
  const secret = await crypto.subtle.importKey("raw", textEncoder.encode(password), "PBKDF2", false, ["deriveKey"]);
  const salt = Uint8Array.from(albumKeySettings.salt.match(/../g), byte => Number.parseInt(byte, 16));
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt, iterations: albumKeySettings.iterations, hash: "SHA-256" },
    secret, { name: "AES-GCM", length: 256 }, false, ["decrypt"]
  );
}

async function fetchBytes(name) {
  const response = await fetch(name);
  if (!response.ok) throw new Error("File unavailable");
  return response.arrayBuffer();
}

async function decryptFile(name, key) {
  const names = albumKeySettings.parts?.[name] ?? [name];
  const chunks = await Promise.all(names.map(fetchBytes));
  const bytes = new Uint8Array(await new Blob(chunks).arrayBuffer());
  return crypto.subtle.decrypt({
    name: "AES-GCM",
    iv: bytes.subarray(0, 12),
    additionalData: textEncoder.encode(name)
  }, key, bytes.subarray(12));
}

async function loadPublishedAlbum(key) {
  let decoded;
  try {
    decoded = await decryptFile("album.bin", key);
  } catch (error) {
    if (error.name === "OperationError") throw new Error("Mật khẩu album không đúng.");
    throw error;
  }
  const album = JSON.parse(new TextDecoder().decode(decoded));
  const opened = new Map();
  async function openFile(ref) {
    if (!ref) return null;
    if (!/^[a-f0-9]{32}\.bin$/.test(ref.src)) throw new Error("Invalid media reference");
    if (!opened.has(ref.src)) opened.set(ref.src, new Blob([await decryptFile(ref.src, key)], { type: ref.type }));
    return opened.get(ref.src);
  }
  for (const photo of album.photos) {
    photo.file = await openFile(photo.file);
    for (const [index, file] of photo.media.entries()) photo.media[index] = await openFile(file);
  }
  for (const movie of album.movies) movie.file = await openFile(movie.file);
  return album;
}

function launchAlbum() {
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "album.js";
    script.onload = resolve;
    script.onerror = () => {
      script.remove();
      reject(new Error("Album script unavailable"));
    };
    document.head.append(script);
  });
}

passwordForm.addEventListener("submit", async event => {
  event.preventDefault();
  if (passwordButton.disabled) return;
  if (!globalThis.isSecureContext || !crypto.subtle) {
    unlockStatus.textContent = "Mở album qua HTTPS hoặc localhost.";
    return;
  }
  const password = passwordInput.value;
  passwordInput.value = "";
  passwordButton.disabled = true;
  unlockStatus.textContent = "Đang mở album…";
  try {
    globalThis.publishedAlbum = await loadPublishedAlbum(await albumKey(password));
    await launchAlbum();
    document.getElementById("password-gate").hidden = true;
    document.getElementById("story-flow").hidden = false;
    document.getElementById("hero-title").focus();
  } catch (error) {
    delete globalThis.publishedAlbum;
    unlockStatus.textContent = error.message === "Mật khẩu album không đúng."
      ? error.message
      : "Album chưa tải được. Hãy thử lại.";
    passwordInput.focus();
  } finally {
    passwordButton.disabled = false;
  }
});
